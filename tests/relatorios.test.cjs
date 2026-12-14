const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function modulo(caminho, exports, contexto = {}) {
  const source = fs.readFileSync(caminho, 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
  return vm.runInNewContext(`${source}\n(${exports});`, contexto);
}

const PERFIL = { id: 'gerador', nome: 'Profissional do teste', ativo: true, auth_id: 'sessao' };
const PACIENTE = { id: 'paciente', codigo_internacao: 'INT-101', identificacao: 'Registro sintético', ativo: false, setor_id: 'setor', leito: 'Antigo', leito_detalhe: { identificacao: 'L-12' } };
const PASSAGEM = { id: 'passagem', paciente_id: PACIENTE.id, profissional_id: PERFIL.id, ativo: false, rascunho: true, data_hora: '2026-12-07T16:45:12Z' };

function cliente({ tabelas, erro, usuarioFinal = 'sessao', limite = 29 } = {}) {
  const chamadas = [];
  let leiturasSessao = 0;
  const registros = {
    profissionais: [PERFIL], pacientes: [PACIENTE], setores: [{ id: 'setor', nome: 'Setor de teste' }],
    passagens_plantao: [PASSAGEM], itens_checklist: [], confirmacoes_checklist: [], pendencias: [], ...tabelas,
  };
  const supabase = {
    auth: { async getUser() {
      chamadas.push({ tabela: 'auth' });
      const id = leiturasSessao++ === 0 ? 'sessao' : usuarioFinal;
      return erro?.('auth') || { data: { user: { id } } };
    } },
    async rpc(nome) {
      chamadas.push({ tabela: 'rpc', nome });
      return erro?.('rpc') || { data: true };
    },
    from(tabela) {
      let inicio = 0, fim = 0, individual = false, contagem, campos;
      const filtros = [];
      const ordem = [];
      const query = {
        select(selecao, opcoes) { campos = selecao; contagem = opcoes?.count; return query; },
        eq(campo, valor) { filtros.push({ campo, valores: [valor] }); return query; },
        in(campo, valores) { filtros.push({ campo, valores }); return query; },
        order(campo) { ordem.push(campo); return query; },
        range(de, ate) { inicio = de; fim = ate; return query; },
        single() { individual = true; return query; },
        then(resolve, reject) {
          let data = (registros[tabela] ?? []).filter((row) => filtros.every(({ campo, valores }) => valores.includes(row[campo])));
          chamadas.push({ tabela, inicio, fim, filtros, campos });
          const falha = erro?.(tabela, inicio);
          if (falha) return Promise.resolve(falha).then(resolve, reject);
          if (individual) {
            return Promise.resolve(data.length === 1 ? { data: data[0] } : { error: { code: 'PGRST116' } }).then(resolve, reject);
          }
          data = data.sort((a, b) => {
            for (const campo of ordem) {
              const comparacao = String(a[campo]).localeCompare(String(b[campo]));
              if (comparacao) return comparacao;
            }
            return 0;
          });
          const count = contagem === 'exact' ? data.length : null;
          return Promise.resolve({ data: data.slice(inicio, Math.min(fim + 1, inicio + limite)), count }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  const carregar = modulo('src/services/relatorioDados.js', 'carregarDadosRelatorio', { supabase });
  return { carregar, chamadas };
}

test('reúne histórico arquivado e todos os filhos paginados sob limite menor do servidor', async () => {
  const registros = (total, montar) => Array.from({ length: total }, (_, i) => montar(String(i).padStart(3, '0')));
  const passagens = [PASSAGEM, ...registros(105, (i) => ({ ...PASSAGEM, id: `p${i}`, ativo: true, data_hora: '2026-12-06T10:00:00Z' }))];
  const itens = registros(103, (i) => ({ id: `item${i}`, passagem_id: PASSAGEM.id, registrado_por: PERFIL.id }));
  const pendencias = registros(104, (i) => ({ id: `pend${i}`, passagem_id: PASSAGEM.id }));
  const confirmacoes = registros(102, (i) => ({ item_id: itens[0].id, confirmado_por: `prof${i}` }));
  const autores = confirmacoes.map(({ confirmado_por: id }) => ({ id, nome: `Nome ${id}` }));
  const { carregar, chamadas } = cliente({ tabelas: {
    passagens_plantao: [...passagens, { ...PASSAGEM, id: 'outro-paciente', paciente_id: 'outro' }],
    itens_checklist: itens, pendencias, confirmacoes_checklist: confirmacoes, profissionais: [PERFIL, ...autores],
  } });

  const dados = await carregar(PACIENTE.id);

  assert.equal(dados.paciente.leito, 'L-12');
  assert.equal(dados.paciente.setor, 'Setor de teste');
  assert.equal(dados.paciente.ativo, false);
  assert.equal(dados.geradoPor.id, PERFIL.id);
  assert.ok(Number.isFinite(Date.parse(dados.geradoEm)));
  assert.equal(dados.passagens.length, passagens.length);
  assert.equal(dados.passagens[0].id, 'p000');
  assert.equal(dados.passagens.at(-1).id, PASSAGEM.id);
  assert.equal(dados.passagens.at(-1).ativo, false);
  assert.equal(dados.itensChecklist.length, itens.length);
  assert.equal(dados.pendencias.length, pendencias.length);
  assert.equal(dados.confirmacoes.length, confirmacoes.length);
  assert.equal(dados.profissionais.length, autores.length + 1);
  assert.ok(chamadas.some(({ tabela, inicio }) => tabela === 'confirmacoes_checklist' && inicio > 0));
  assert.ok(chamadas.filter(({ tabela, inicio }) => tabela === 'itens_checklist' && inicio === 0).length < 5);
  assert.equal(chamadas[1].nome, 'pp_relatorio_historico_disponivel');
});

test('não carrega histórico quando a sessão, o perfil, a migração ou o paciente não estão autorizados', async () => {
  const cenarios = [
    [{ erro: (tabela) => tabela === 'auth' && { error: { message: 'sessão expirada' } } }, /Entre novamente/],
    [{ erro: (tabela) => tabela === 'rpc' && { data: false } }, /histórico completo/],
    [{ erro: (tabela) => tabela === 'rpc' && { error: { code: 'PGRST202' } } }, /histórico completo/],
    [{ tabelas: { profissionais: [{ ...PERFIL, ativo: false }] } }, /perfil profissional ativo/],
    [{ tabelas: { pacientes: [] } }, /seu acesso ao setor/],
  ];
  for (const [opcoes, mensagem] of cenarios) {
    const { carregar, chamadas } = cliente(opcoes);
    await assert.rejects(carregar(PACIENTE.id), mensagem);
    assert.ok(!chamadas.some(({ tabela }) => tabela === 'passagens_plantao'));
  }
});

test('uma falha na segunda página impede a emissão dos dados parciais', async () => {
  const pendencias = Array.from({ length: 35 }, (_, i) => ({ id: i, passagem_id: PASSAGEM.id }));
  const { carregar } = cliente({ tabelas: { pendencias }, erro: (tabela, inicio) => (
    tabela === 'pendencias' && inicio > 0 ? { error: { message: 'Conteúdo do banco não deve aparecer no erro' } } : null
  ) });
  await assert.rejects(carregar(PACIENTE.id), { message: 'Não foi possível carregar as pendências do relatório. Tente novamente.' });
});

test('recusa emitir histórico quando a sessão muda durante a leitura', async () => {
  const { carregar } = cliente({ usuarioFinal: 'sessao-diferente' });
  await assert.rejects(carregar(PACIENTE.id), /sessão mudou/);
});

const rotulos = modulo('src/utils/fichaLabels.js', '{ agruparFicha, fichaLabels, tituloFormulario }');
const montarHtml = modulo('src/utils/relatorioHtml.js', 'montarRelatorioHtml', rotulos);
const EMISSAO = '2026-12-07T16:45:12Z';

test('imprime identificação, fichas e checklist, escapando conteúdo dinâmico', () => {
  const html = montarHtml({
    paciente: { ...PACIENTE, identificacao: '<img src="x" onerror="alert(1)">', leito: 'L&12', setor: '<setor>' },
    passagens: [{ ...PASSAGEM,
      tipo_ficha: 'obstetrica', estado_geral: '<Estável>', observacao: 'Primeira linha\nSegunda & última',
      ficha: { dor: 0, dieta: false, nova_coluna: '<script>alert(1)</script>', bloco: { x: '&' }, constructor: 'campo antigo' },
    }],
    itensChecklist: [{ id: 'item', passagem_id: PASSAGEM.id, descricao: 'Cuidado < A', prioridade: 'critico', registrado_por: 'registro', cancelado_por: 'cancelamento', cancelado_em: EMISSAO }],
    confirmacoes: [{ item_id: 'item', confirmado_por: 'confirmação', confirmado_em: EMISSAO }],
    pendencias: [{ passagem_id: PASSAGEM.id, descricao: 'Pendência < B', status: 'concluida' }],
    profissionais: [{ id: 'registro', nome: 'Responsável A' }, { id: 'cancelamento', nome: 'Responsável B' }, { id: 'confirmação', nome: 'Responsável C' }],
    geradoPor: { ...PERFIL, nome: 'A & <B>', matricula: 'teste-01' }, geradoEm: EMISSAO,
  });

  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /@page \{ size: A4/);
  assert.match(html, /&lt;img src=&quot;x&quot; onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.doesNotMatch(html, /<(img|script)\b/i);
  assert.match(html, /Arquivada · Em preenchimento/);
  assert.match(html, /Primeira linha\nSegunda &amp; última/);
  assert.match(html, /Formulário legado · Obstetrícia/);
  assert.match(html, /<dt>Dor<\/dt><dd>0<\/dd>/);
  assert.match(html, /<dt>Dieta<\/dt><dd>false<\/dd>/);
  assert.match(html, /nova coluna<\/dt><dd>&lt;script&gt;/);
  assert.match(html, /<dt>constructor<\/dt><dd>campo antigo<\/dd>/);
  assert.match(html, /&quot;x&quot;: &quot;&amp;&quot;/);
  assert.match(html, /Cuidado &lt; A/);
  assert.match(html, /<dt>Registrado por<\/dt><dd>Responsável A<\/dd>/);
  assert.match(html, /<dt>Cancelado por<\/dt><dd>Responsável B<\/dd>/);
  assert.match(html, /Recebimento confirmado por Responsável C/);
  assert.match(html, /Pendência &lt; B/);
  assert.match(html, /Concluída/);
  for (const trecho of [html.match(/<header>[\s\S]+?<\/header>/)[0], html.match(/<footer>[\s\S]+?<\/footer>/)[0]]) {
    assert.match(trecho, /A &amp; &lt;B&gt;/);
    assert.match(trecho, /07\/12\/2026,\s*13:45:12 \(horário de Brasília\)/);
    assert.match(trecho, /teste-01/);
  }
});

test('gera relatório legível mesmo sem passagens', () => {
  const html = montarHtml({ paciente: PACIENTE, passagens: [], itensChecklist: [], pendencias: [], confirmacoes: [], profissionais: [], geradoPor: PERFIL, geradoEm: EMISSAO });
  assert.match(html, /Nenhuma passagem de plantão registrada/);
  assert.match(html, /Fim do relatório/);
});

function fluxoNativo({ sistema = 'android', permiteCompartilhar = true, falhaNaGeracao = false, aoCriarArquivo } = {}) {
  const chamadas = [];
  const gerar = modulo('src/services/relatorios.js', 'gerarRelatorioPaciente', {
    Platform: { OS: sistema },
    carregarDadosRelatorio: async () => ({}),
    montarRelatorioHtml: () => '<p>Relatório de teste</p>',
    Print: {
      async printToFileAsync(opcoes) {
        chamadas.push(['gerar', opcoes]);
        if (falhaNaGeracao) throw new Error('Erro interno de teste');
        aoCriarArquivo?.();
        return { uri: 'file:///teste.pdf' };
      },
      async printAsync(opcoes) { chamadas.push(['imprimir', opcoes]); },
    },
    Sharing: {
      isAvailableAsync: async () => permiteCompartilhar,
      shareAsync: async (uri) => { chamadas.push(['compartilhar', uri]); },
    },
    deleteAsync: async (uri) => { chamadas.push(['limpar', uri]); },
  });
  return { gerar, chamadas };
}

test('compartilha o arquivo A4 e faz a limpeza após a ação, sem compartilhar quando a criação falha', async () => {
  const { gerar, chamadas } = fluxoNativo();
  await gerar(PACIENTE.id);
  assert.deepEqual(chamadas.map(([acao]) => acao), ['gerar', 'compartilhar', 'limpar']);
  assert.equal(chamadas[0][1].width, 595);
  assert.equal(chamadas[0][1].height, 842);

  const falha = fluxoNativo({ falhaNaGeracao: true });
  await assert.rejects(falha.gerar(PACIENTE.id), /Não foi possível abrir o relatório em PDF/);
  assert.deepEqual(falha.chamadas.map(([acao]) => acao), ['gerar']);
});

test('abre impressão sem compartilhamento e remove o arquivo mesmo se a tela fechar durante a criação', async () => {
  const android = fluxoNativo({ permiteCompartilhar: false });
  await android.gerar(PACIENTE.id);
  assert.deepEqual(android.chamadas.map(([acao]) => acao), ['gerar', 'imprimir', 'limpar']);
  assert.match(android.chamadas[1][1].html, /Relatório de teste/);

  const ios = fluxoNativo({ sistema: 'ios', permiteCompartilhar: false });
  await ios.gerar(PACIENTE.id);
  assert.equal(ios.chamadas[1][1].uri, 'file:///teste.pdf');

  const controller = new AbortController();
  const cancelado = fluxoNativo({ aoCriarArquivo: () => controller.abort() });
  await cancelado.gerar(PACIENTE.id, { signal: controller.signal });
  assert.deepEqual(cancelado.chamadas.map(([acao]) => acao), ['gerar', 'limpar']);
});
