import { supabase } from '../lib/supabase';

const TAMANHO_PAGINA = 100;
const TAMANHO_LOTE = 100;
const MENSAGEM_ID_INTERNACAO = 'A identificação desta internação não está disponível. Entre em contato com o suporte.';

async function consultar(query, mensagem) {
  let resultado;
  try {
    resultado = await query;
  } catch {
    // A mensagem da operação evita expor dados do banco na interface.
  }
  if (resultado && !resultado.error) return resultado;
  if (['42703', 'PGRST204'].includes(resultado?.error?.code) && resultado.error.message?.includes('codigo_internacao')) {
    throw new Error(MENSAGEM_ID_INTERNACAO);
  }
  throw new Error(mensagem);
}

async function buscarPaginas({ tabela, campos, filtro, ordem, descricao }) {
  const registros = [];
  const mensagem = `Não foi possível carregar ${descricao} do relatório. Tente novamente.`;
  let total;

  // Conta a primeira página para respeitar também limites do servidor menores que o solicitado.
  do {
    const inicio = registros.length;
    let query = filtro(supabase.from(tabela).select(campos, inicio === 0 ? { count: 'exact' } : undefined));
    for (const campo of ordem) query = query.order(campo);
    const { data, count } = await consultar(query.range(inicio, inicio + TAMANHO_PAGINA - 1), mensagem);
    if (inicio === 0) total = count;
    if (!Number.isInteger(total) || !Array.isArray(data) || inicio + data.length > total || (!data.length && inicio < total)) {
      throw new Error(mensagem);
    }
    registros.push(...data);
  } while (registros.length < total);

  if (new Set(registros.map((registro) => JSON.stringify(ordem.map((campo) => registro[campo])))).size !== registros.length) {
    throw new Error(mensagem);
  }
  return registros;
}

async function buscarPorLotes(ids, campo, consulta) {
  const registros = [];
  for (let inicio = 0; inicio < ids.length; inicio += TAMANHO_LOTE) {
    const lote = ids.slice(inicio, inicio + TAMANHO_LOTE);
    const pagina = await buscarPaginas({ ...consulta, filtro: (query) => query.in(campo, lote) });
    registros.push(...pagina);
  }
  return registros;
}

function ordenarPorData(registros, campo) {
  const data = (registro) => {
    const instante = Date.parse(registro[campo]);
    return Number.isFinite(instante) ? instante : Infinity;
  };
  // A ordem por chave do banco é preservada quando os horários coincidem.
  return registros.sort((a, b) => data(a) - data(b));
}

async function buscarUsuario() {
  const mensagem = 'Entre novamente para gerar o relatório.';
  const { data } = await consultar(supabase.auth.getUser(), mensagem);
  if (!data?.user?.id) throw new Error(mensagem);
  return data.user;
}

export async function carregarDadosRelatorio(pacienteId) {
  if (pacienteId == null || pacienteId === '') throw new Error('Paciente não informado.');

  const usuario = await buscarUsuario();
  const mensagemHistorico = 'O histórico completo não está disponível. Entre em contato com o suporte.';
  const { data: disponivel } = await consultar(supabase.rpc('pp_relatorio_historico_disponivel'), mensagemHistorico);
  if (disponivel !== true) throw new Error(mensagemHistorico);

  const { data: geradoPor } = await consultar(supabase.from('profissionais')
    .select('id, nome, matricula, funcao, ativo')
    .eq('auth_id', usuario.id)
    .single(), 'Não foi possível identificar seu perfil profissional.');
  if (geradoPor?.ativo !== true || geradoPor.id == null || !geradoPor.nome?.trim()) {
    throw new Error('Um perfil profissional ativo e identificado é necessário para gerar o relatório.');
  }

  const mensagemPaciente = 'Não foi possível consultar este paciente. Verifique seu acesso ao setor.';
  const { data: paciente } = await consultar(supabase.from('pacientes')
    .select('id, codigo_internacao, identificacao, prontuario, leito, setor_id, ativo, data_alta, leito_detalhe:leitos!pacientes_leito_id_fkey(identificacao)')
    .eq('id', pacienteId)
    .single(), mensagemPaciente);
  if (!paciente) throw new Error(mensagemPaciente);
  if (typeof paciente.codigo_internacao !== 'string' || !paciente.codigo_internacao.trim()) throw new Error(MENSAGEM_ID_INTERNACAO);

  const [{ data: setor }, passagens] = await Promise.all([
    consultar(supabase.from('setores').select('nome').eq('id', paciente.setor_id).single(), mensagemPaciente),
    buscarPaginas({
      tabela: 'passagens_plantao',
      campos: 'id, profissional_id, data_hora, estado_geral, observacao, ficha, tipo_ficha, perfil_formulario, rascunho, ativo',
      filtro: (query) => query.eq('paciente_id', paciente.id),
      ordem: ['id'],
      descricao: 'as passagens de plantão',
    }),
  ]);
  if (!setor) throw new Error(mensagemPaciente);

  const passagemIds = passagens.map(({ id }) => id);
  const [itensChecklist, pendencias] = await Promise.all([
    buscarPorLotes(passagemIds, 'passagem_id', {
      tabela: 'itens_checklist',
      campos: 'id, passagem_id, descricao, prioridade, registrado_por, registrado_em, atualizado_em, cancelado_em, cancelado_por',
      ordem: ['id'],
      descricao: 'os itens de checklist',
    }),
    buscarPorLotes(passagemIds, 'passagem_id', {
      tabela: 'pendencias',
      campos: 'id, passagem_id, descricao, status',
      ordem: ['id'],
      descricao: 'as pendências',
    }),
  ]);
  const confirmacoes = await buscarPorLotes(itensChecklist.map(({ id }) => id), 'item_id', {
    tabela: 'confirmacoes_checklist',
    campos: 'item_id, confirmado_por, confirmado_em',
    ordem: ['item_id', 'confirmado_por'],
    descricao: 'as confirmações de recebimento',
  });

  const idsProfissionais = new Map();
  for (const id of [
    ...passagens.map((passagem) => passagem.profissional_id),
    ...itensChecklist.flatMap((item) => [item.registrado_por, item.cancelado_por]),
    ...confirmacoes.map((confirmacao) => confirmacao.confirmado_por),
  ]) {
    if (id != null && id !== '' && String(id) !== String(geradoPor.id)) idsProfissionais.set(String(id), id);
  }
  const profissionais = await buscarPorLotes([...idsProfissionais.values()], 'id', {
    tabela: 'profissionais', campos: 'id, nome', ordem: ['id'], descricao: 'os nomes dos profissionais',
  });

  // As policies podem ocultar filhos sem erro se o acesso for revogado durante a coleta.
  const [{ data: historicoDisponivel }, { data: pacienteAtual }] = await Promise.all([
    consultar(supabase.rpc('pp_relatorio_historico_disponivel'), mensagemHistorico),
    consultar(supabase.from('pacientes').select('id, setor_id').eq('id', paciente.id).single(), mensagemPaciente),
  ]);
  if (historicoDisponivel !== true || !pacienteAtual || String(pacienteAtual.setor_id) !== String(paciente.setor_id)) {
    throw new Error('Seu acesso ao paciente mudou durante a geração do relatório. Tente novamente.');
  }
  const usuarioAtual = await buscarUsuario();
  if (usuarioAtual.id !== usuario.id) throw new Error('A sessão mudou durante a geração do relatório. Tente novamente.');

  return {
    paciente: { ...paciente, leito: paciente.leito_detalhe?.identificacao ?? paciente.leito, setor: setor.nome },
    passagens: ordenarPorData(passagens, 'data_hora'),
    itensChecklist: ordenarPorData(itensChecklist, 'registrado_em'),
    pendencias,
    confirmacoes: ordenarPorData(confirmacoes, 'confirmado_em'),
    profissionais: [...profissionais, { id: geradoPor.id, nome: geradoPor.nome }],
    geradoPor,
    geradoEm: new Date().toISOString(),
  };
}
