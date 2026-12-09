const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { transformSync } = require('@babel/core');

function modulo(arquivo, nome, contexto = {}, jsx = false) {
  let codigo = fs.readFileSync(arquivo, 'utf8').replace(/^import .*$/gm, '').replace(/^export (default )?/gm, '');
  if (jsx) codigo = transformSync(codigo, { configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx'] }).code;
  return vm.runInNewContext(`${codigo}\n(${nome});`, contexto);
}

const normalizar = modulo('src/utils/perfilFormulario.js', 'normalizarFuncaoFormulario');
const rotulos = modulo('src/utils/fichaLabels.js', '{ agruparFicha, fichaLabels, tituloFormulario }');

test('reconhece as funções de enfermagem e rejeita cargos administrativos ou distintos', () => {
  for (const nome of ['Enfermeira', 'Enfermeiro(a)', ' ENFERMEIRO assistencial ']) assert.equal(normalizar(nome), 'enfermeiro');
  for (const nome of ['Técnico', 'Técnica de enfermagem', 'TÉCNICA   enfermagem', 'Técnico em Enfermagem']) assert.equal(normalizar(nome), 'tecnico');
  for (const nome of ['Administrador', 'Técnico de laboratório', 'Técnico de enfermagem aprendiz', 'enfermeirostrução']) assert.equal(normalizar(nome), null);
});

function apiComPerfil(resultado) {
  const chamadas = [];
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'auth' } } } }) },
    rpc: async (nome) => { chamadas.push(['rpc', nome]); return resultado; },
    from(tabela) {
      let data = tabela === 'pacientes' ? { ativo: true } : { id: 'profissional', ativo: true };
      const query = {
        select() { return query; },
        eq() { return query; },
        single() { return query; },
        insert(payload) { chamadas.push(['insert', tabela, payload]); data = { id: 'passagem', ...payload }; return query; },
        update(payload) { chamadas.push(['update', tabela, payload]); data = [{ id: 'passagem', ...payload }]; return query; },
        then: (resolve, reject) => Promise.resolve({ data }).then(resolve, reject),
      };
      return query;
    },
  };
  return { api: modulo('src/services/api.js', 'passagensApi', { supabase }), chamadas };
}

test('create e update recusam função indisponível, não habilitada ou divergente antes de gravar', async () => {
  for (const [resultado, mensagem] of [
    [{ data: null }, /não está habilitada/], [{ error: { code: 'PGRST202' } }, /Não foi possível verificar sua função/],
    [{ data: 'tecnico' }, /Sua função profissional mudou/],
  ]) {
    const { api, chamadas } = apiComPerfil(resultado);
    const dados = { paciente_id: 'internacao', perfil_formulario: 'enfermeiro', estado_geral: 'Estável' };
    await assert.rejects(api.create(dados), mensagem);
    await assert.rejects(api.update('rascunho', dados), mensagem);
    assert.deepEqual(chamadas, [['rpc', 'pp_perfil_formulario_atual'], ['rpc', 'pp_perfil_formulario_atual']]);
  }
});

test('persiste o perfil técnico sem campos reservados e a classificação do enfermeiro junto da passagem', async () => {
  const ficha = { nivel_dependencia: 'Alta Dependência', estado_geral: 'Atenção', dor: 0, dieta: false, _atualizar_dependencia: true };
  const dados = { paciente_id: 'internacao', estado_geral: 'Atenção', ficha, tipo_ficha: 'obstetrica' };
  const tecnico = apiComPerfil({ data: 'tecnico' });
  await tecnico.api.create({ ...dados, atualizarDependencia: true });
  await tecnico.api.update('rascunho-legado', dados);
  for (const [, tabela, payload] of tecnico.chamadas.filter(([acao]) => acao !== 'rpc')) {
    assert.equal(tabela, 'passagens_plantao');
    assert.equal(payload.perfil_formulario, 'tecnico');
    assert.equal(payload.estado_geral, null);
    assert.equal(payload.tipo_ficha, 'obstetrica');
    assert.deepEqual(Object.entries(payload.ficha), [['dor', 0], ['dieta', false]]);
  }
  const enfermeiro = apiComPerfil({ data: 'enfermeiro' });
  await enfermeiro.api.update('rascunho', dados);
  assert.equal(enfermeiro.chamadas.length, 2);
  assert.equal(enfermeiro.chamadas[1][1], 'passagens_plantao');
  assert.equal(enfermeiro.chamadas[1][2].perfil_formulario, 'enfermeiro');
  assert.equal(enfermeiro.chamadas[1][2].estado_geral, 'Atenção');
  assert.equal(enfermeiro.chamadas[1][2].ficha.nivel_dependencia, 'Alta Dependência');
  assert.ok(!Object.hasOwn(enfermeiro.chamadas[1][2].ficha, '_atualizar_dependencia'));
  await enfermeiro.api.update('rascunho', { ...dados, atualizarDependencia: true });
  assert.equal(enfermeiro.chamadas[3][2].ficha._atualizar_dependencia, true);
  assert.equal(ficha.estado_geral, 'Atenção');
});

test('mantém a avaliação crítica anterior quando a última passagem é técnica e não tem estado geral', async () => {
  const tecnica = { id: 'passagem-tecnica', estado_geral: null, rascunho: false, data_hora: '2026-12-01T18:30:00Z' };
  const enfermeiro = { id: 'passagem-enfermeiro', estado_geral: 'Crítico', rascunho: false, data_hora: '2026-12-01T08:00:00Z', finalizada_em: '2026-12-01T18:00:00Z' };
  const antiga = { id: 'passagem-anterior', estado_geral: 'Estável', data_hora: '2026-12-01T17:30:00Z' };
  const escolher = modulo('src/utils/perfilFormulario.js', 'avaliacaoMaisRecente');
  assert.equal(escolher([tecnica, antiga, enfermeiro, { ...tecnica, estado_geral: 'Atenção', rascunho: true }]), enfermeiro);

  const chamadas = [];
  const avaliacao = { paciente_id: 'internacao', passagem_id: enfermeiro.id, estado_geral: 'Crítico' };
  let retorno = { data: [avaliacao] };
  const supabase = {
    async rpc(nome, parametros) { chamadas.push([nome, parametros]); return retorno; },
    from(tabela) {
      const data = tabela === 'pacientes' ? [{ id: 'internacao', passagens_plantao: [tecnica] }] : [];
      const query = {
        select() { return query; }, eq() { return query; }, order() { return query; }, limit() { return query; },
        in() { return query; }, then: (resolve, reject) => Promise.resolve({ data }).then(resolve, reject),
      };
      return query;
    },
  };
  const api = modulo('src/services/api.js', 'pacientesApi', { supabase });
  const [internacao] = await api.listBySetor('setor');
  assert.equal(internacao.ultima, tecnica);
  assert.equal(internacao.avaliacao, avaliacao);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0][0], 'pp_ultimas_avaliacoes');
  assert.equal(chamadas[0][1].p_paciente_ids[0], 'internacao');

  retorno = { error: { code: 'PGRST202' } };
  await assert.rejects(api.listBySetor('setor'), /Não foi possível consultar as avaliações clínicas/);
});

const React = { Fragment: 'Fragment', createElement: (tipo, props, ...filhos) => ({ tipo, props: props ?? {}, filhos }) };
const componentes = Object.fromEntries(['View', 'Text', 'TextInput', 'ScrollView', 'FormScrollView', 'KeyboardAvoidingView', 'ActivityIndicator', 'TouchableOpacity', 'Pressable', 'EstadoBadge'].map((tipo) => [tipo, tipo]));
const niveis = modulo('src/utils/formatters.js', 'NIVEIS_DEPENDENCIA');
const internacao = modulo('src/utils/internacao.js', '{ AVISO_MIGRACAO_INTERNACAO, CODIGO_INTERNACAO_INDISPONIVEL, codigoInternacao }');
const tema = modulo('src/theme.js', '{ colors, space, radius, shadow, estadoVisual }');
const paciente = { id: 'internacao', identificacao: 'Paciente fictício', codigo_internacao: 'INT-12', nivel_dependencia: 'Cuidados Mínimos' };

function texto(arvore) {
  if (Array.isArray(arvore)) return arvore.map(texto).join('');
  if (arvore && typeof arvore === 'object') return texto(arvore.filhos);
  return typeof arvore === 'string' ? arvore : '';
}

function botao(arvore, rotulo) {
  if (!arvore || typeof arvore !== 'object') return null;
  if (arvore.tipo === 'TouchableOpacity' && texto(arvore) === rotulo) return arvore;
  return (Array.isArray(arvore) ? arvore : arvore.filhos).map((filho) => botao(filho, rotulo)).find(Boolean) ?? null;
}

const SALVAR = 'Salvar rascunho e continuar depois';
const concluirConsultas = () => new Promise((resolve) => setImmediate(resolve));

function montarTela({ consultar, passagem }) {
  const slots = [];
  const fila = [];
  const acoes = [];
  let cursor = 0;
  const iguais = (a, b) => a?.length === b.length && b.every((valor, i) => Object.is(valor, a[i]));
  const agendar = (fn, deps) => {
    const indice = cursor++;
    if (!iguais(slots[indice]?.deps, deps)) fila.push(() => {
      slots[indice]?.limpar?.();
      slots[indice] = { deps, limpar: fn() };
    });
  };
  const Tela = modulo('src/screens/NovaPassagemScreen.js', 'NovaPassagemScreen', {
    React, ...componentes, ...tema, ...internacao, ...rotulos, Platform: { OS: 'ios' },
    StyleSheet: { create: (estilos) => estilos }, Alert: { alert: (...args) => acoes.push(['erro', ...args]) },
    ESTADOS_GERAIS: ['Estável', 'Atenção', 'Crítico'], NIVEIS_DEPENDENCIA: niveis, normalizarFuncaoFormulario: normalizar,
    useAuth: () => ({ session: { user: { id: 'auth' } }, profissional: { funcao: 'Administrador', nivel_acesso: 'admin' } }),
    getPerfilFormularioAtual: consultar, getMeuProfissionalId: async () => 'profissional', checklistApi: { listByPassagem: async () => [] },
    passagensApi: { create: async (dados) => acoes.push(['criar', dados]), update: async (id, dados) => acoes.push(['editar', id, dados]) },
    useState(inicial) {
      const indice = cursor++;
      if (!Object.hasOwn(slots, indice)) slots[indice] = inicial;
      return [slots[indice], (valor) => { slots[indice] = typeof valor === 'function' ? valor(slots[indice]) : valor; }];
    },
    useRef(current) { const i = cursor++; return slots[i] ?? (slots[i] = { current }); },
    useCallback(fn, deps) {
      const i = cursor++;
      if (!iguais(slots[i]?.deps, deps)) slots[i] = { fn, deps };
      return slots[i].fn;
    },
    useEffect: agendar, useFocusEffect: (fn) => agendar(fn, [fn]),
  }, true);
  return { acoes, render() {
    cursor = 0;
    const arvore = Tela({ route: { params: { paciente, passagem } }, navigation: { goBack() {}, replace: (...args) => acoes.push(['nova', ...args]) } });
    fila.splice(0).forEach((fn) => fn());
    return arvore;
  } };
}

test('aguarda a função do servidor, oferece nova tentativa e libera os dois subtipos técnicos sem campos de enfermeiro', async () => {
  let tentativas = 0;
  const tela = montarTela({ consultar: async () => {
    if (++tentativas === 1) throw new Error('Sua função profissional não está habilitada.');
    return 'tecnico';
  } });
  assert.match(texto(tela.render()), /Verificando sua função profissional/);
  await concluirConsultas();
  const bloqueada = tela.render();
  assert.match(texto(bloqueada), /Sua função profissional não está habilitada/);
  assert.equal(botao(bloqueada, SALVAR), null);
  botao(bloqueada, 'Tentar novamente').props.onPress();
  tela.render();
  await concluirConsultas();
  const clinica = tela.render();
  assert.match(texto(clinica), /Formulário do técnico de enfermagem.*Avaliação clínica/);
  assert.doesNotMatch(texto(clinica), /Estado geral|Nível de dependência/);
  botao(clinica, 'Obstetrícia').props.onPress();
  const obstetrica = tela.render();
  assert.match(texto(obstetrica), /Avaliação materna.*Cuidados para o próximo plantão/);
  assert.doesNotMatch(texto(obstetrica), /Estado geral|Nível de dependência/);
  await botao(obstetrica, SALVAR).props.onPress();
  assert.equal(tela.acoes[0][1].estado_geral, null);
  assert.equal(tela.acoes[0][1].perfil_formulario, 'tecnico');
  assert.equal(tela.acoes[0][1].tipo_ficha, 'obstetrica');
});

test('conserva a classificação própria do rascunho legado do enfermeiro e bloqueia alteração de perfil já definido', async () => {
  const passagem = { id: 'rascunho', rascunho: true, perfil_formulario: null, estado_geral: 'Atenção', ficha: { nivel_dependencia: 'Cuidados Intermediários', dor: 'Sim' } };
  const tela = montarTela({ consultar: async () => 'enfermeiro', passagem });
  tela.render();
  await concluirConsultas();
  const formulario = tela.render();
  assert.match(texto(formulario), /Formulário do enfermeiro.*Estado geral.*Nível de dependência/);
  await botao(formulario, SALVAR).props.onPress();
  const [, id, dados] = tela.acoes[0];
  assert.equal(id, passagem.id);
  assert.equal(dados.ficha.nivel_dependencia, 'Cuidados Intermediários');
  assert.equal(dados.ficha.dor, 'Sim');
  assert.equal(dados.atualizarDependencia, false);
  botao(tela.render(), 'Intermediários').props.onPress();
  await botao(tela.render(), SALVAR).props.onPress();
  assert.equal(tela.acoes[1][2].atualizarDependencia, true);

  const outroPerfil = montarTela({ consultar: async () => 'tecnico', passagem: { ...passagem, perfil_formulario: 'enfermeiro' } });
  outroPerfil.render();
  await concluirConsultas();
  const bloqueada = outroPerfil.render();
  assert.match(texto(bloqueada), /Este rascunho pertence a outro tipo de formulário/);
  assert.equal(botao(bloqueada, SALVAR), null);
  botao(bloqueada, 'Registrar nova passagem').props.onPress();
  assert.equal(outroPerfil.acoes[0][1], 'NovaPassagem');
  assert.ok(!Object.hasOwn(outroPerfil.acoes[0][2], 'passagem'));
});

test('histórico e PDF exibem perfil e subtipo e preservam os dados legados', () => {
  const comum = { data_hora: '2026-12-01T19:00:00Z', rascunho: false };
  const passagens = [
    { ...comum, id: 'a', perfil_formulario: null, tipo_ficha: 'clinica', estado_geral: 'Atenção', ficha: { nivel_dependencia: 'Alta Dependência' } },
    { ...comum, id: 'b', perfil_formulario: 'tecnico', tipo_ficha: 'obstetrica', estado_geral: null, ficha: { dor: 'Sim' } },
  ];
  const Cartao = modulo('src/components/PassagemCard.js', 'PassagemCard', {
    ...componentes, ...tema, ...rotulos, React, formatData: () => '', STATUS_PENDENCIA: {}, StyleSheet: { create: (estilos) => estilos },
  }, true);
  assert.match(texto(Cartao({ item: passagens[0] })), /Formulário legado · Clínica \/ cirúrgica.*Alta Dependência/);
  assert.match(texto(Cartao({ item: passagens[1] })), /Formulário do técnico de enfermagem · Obstetrícia/);
  assert.equal(tema.estadoVisual(null).rotulo, 'Sem avaliação');

  const montarRelatorio = modulo('src/utils/relatorioHtml.js', 'montarRelatorioHtml', rotulos);
  const html = montarRelatorio({ paciente, passagens, itensChecklist: [], pendencias: [], confirmacoes: [], profissionais: [], geradoPor: { nome: 'Profissional fictício' }, geradoEm: '2026-12-01T20:00:00Z' });
  assert.match(html, /Formulário legado · Clínica \/ cirúrgica/);
  assert.match(html, /Formulário do técnico de enfermagem · Obstetrícia/);
  assert.match(html, /<dt>Nível de dependência<\/dt><dd>Alta Dependência<\/dd>/);
  assert.match(html, /<dt>Estado geral<\/dt><dd>Atenção<\/dd>/);
});
