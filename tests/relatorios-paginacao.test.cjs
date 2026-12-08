const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');

function source(file) {
  return fs.readFileSync(file, 'utf8').replace(/^import .*;\s*$/gm, '').replace(/^export /gm, '');
}

function load() {
  const code = source('src/utils/fichaLabels.js') + source('src/utils/relatorioHtml.js');
  return vm.runInNewContext(code + '\nmontarRelatorioHtml');
}

const id = (prefix, number) => prefix + String(number).padStart(5, '0');
const dates = (number) => new Date(Date.UTC(2026, 11, 6, 5, number)).toISOString();
const patient = {
  id: 'paciente-sintetico-1', codigo_internacao: 'INT-102', identificacao: 'Paciente & <script>falso</script>', prontuario: 'TESTE-00', leito: '22',
  setor_id: 'setor-1', ativo: false, data_alta: dates(134), leito_detalhe: { identificacao: 'Leito 22-A' },
};
const generator = { id: 'p-1', auth_id: 'sessao-1', nome: 'Geradora "de" Teste', ativo: true, funcao: 'Enfermeira', matricula: 1098 };

function mock(options = {}) {
  const passagens = Array.from({ length: options.total ?? 1011 }, (_, i) => ({
    id: id('passagem-', i), paciente_id: patient.id, ativo: i > 0, rascunho: i === 1 || i === 0,
    ficha: { dor: 0, cuidados: false }, tipo_ficha: 'clinica', profissional_id: 'autor',
    data_hora: dates(1100 - i), observacao: 'Passagem sintética ' + i,
  }));
  const itens = Array.from({ length: passagens.length ? 1021 : 0 }, (_, i) => ({
    id: id('item-', i), passagem_id: passagens[i === 1020 ? passagens.length - 1 : 0].id,
    descricao: 'Cuidado ' + i, registrado_por: 'p-1', cancelado_por: i === 1020 ? 'autor' : null,
    registrado_em: dates(i),
  }));
  const pendencias = Array.from({ length: passagens.length ? 1028 : 0 }, (_, i) => ({
    id: id('pendencia-', i), passagem_id: passagens[i === 1027 ? passagens.length - 1 : 0].id, descricao: 'Pendência ' + i,
  }));
  const confirmacoes = itens.map((item, i) => ({ item_id: itens[i === 1020 ? 1020 : 0].id, confirmado_por: id('confirmador-', i), confirmado_em: dates(i) }));
  const professionals = [generator, { id: 'autor', nome: 'Autor' }, ...confirmacoes.map((item) => ({ id: item.confirmado_por, nome: item.confirmado_por }))];
  const responses = { pacientes: [patient], setores: [{ id: 'setor-1', nome: 'Setor simulado' }], profissionais: professionals, passagens_plantao: passagens, itens_checklist: itens, pendencias, confirmacoes_checklist: confirmacoes };
  const calls = [];
  let requests = 0;
  let rpcCalls = 0;
  const supabase = {
    auth: {
      getSession() { throw new Error('Sessão local indisponível'); },
      async getUser() {
        const user = options.user?.(++requests) ?? { id: 'sessao-1' };
        return user?.error ? user : { data: { user } };
      },
    },
    async rpc(name) {
      assert.equal(name, 'pp_relatorio_historico_disponivel');
      return typeof options.rpc === 'function' ? options.rpc(++rpcCalls) : options.rpc ?? { data: true };
    },
    from(table) {
      const call = { table, filters: [], order: [], start: 0 };
      let match = responses[table];
      const query = {
        select(fields, opts) { call.fields = fields; call.count = opts?.count; return this; },
        eq(column, value) { call.filters.push([column, value]); match = match.filter((row) => row[column] === value); return this; },
        in(column, values) {
          assert.ok(values.length > 0 && values.length <= 100);
          call.filters.push([column, values]);
          const ids = new Set(values);
          match = match.filter((row) => ids.has(row[column]));
          return this;
        },
        order(column) { call.order.push(column); return this; },
        range(start, end) { call.start = start; call.end = end; return this; },
        single() { call.single = true; return this; },
        then(resolve, reject) {
          calls.push(call);
          const failure = options.failure?.(call);
          if (failure instanceof Error) return Promise.reject(failure).then(resolve, reject);
          if (failure) return Promise.resolve(failure).then(resolve, reject);
          if (call.single) return Promise.resolve({ data: match[0] ?? null }).then(resolve, reject);
          const count = call.count === 'exact' ? match.length : null;
          const sorted = [...match].sort((a, b) => call.order.map((k) => String(a[k]).localeCompare(String(b[k]))).find(Boolean) ?? 0);
          const data = sorted.slice(call.start, Math.min(call.end + 1, call.start + (options.limit ?? 37)));
          return Promise.resolve({ data, count }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return {
    calls,
    rows: responses,
    carregar: vm.runInNewContext(source('src/services/relatorioDados.js') + '\ncarregarDadosRelatorio', { supabase }),
  };
}

test('paginação completa dos lotes e descendentes além de 1000, com limite inesperado de 37 por página', async () => {
  const { carregar, calls, rows } = mock();
  const dados = await carregar(patient.id);
  assert.equal(dados.paciente.leito, 'Leito 22-A');
  assert.equal(dados.geradoPor.id, generator.id);
  assert.match(dados.geradoEm, /^\d{4}-\d\d-\d\dT/);
  assert.equal(dados.passagens.length, rows.passagens_plantao.length);
  assert.equal(dados.itensChecklist.length, rows.itens_checklist.length);
  assert.equal(dados.pendencias.length, rows.pendencias.length);
  assert.equal(dados.confirmacoes.length, rows.confirmacoes_checklist.length);
  assert.equal(dados.profissionais.length, rows.profissionais.length);
  assert.equal(dados.passagens[0].id, id('passagem-', 1010));
  assert.equal(dados.passagens.at(-1).ativo, false);
  assert.equal(dados.passagens.at(-1).rascunho, true);
  assert.ok(calls.some((call) => call.table === 'itens_checklist' && call.start >= 999));
  assert.ok(calls.some((call) => call.table === 'pendencias' && call.start >= 999));
  assert.ok(calls.some((call) => call.table === 'confirmacoes_checklist' && call.start >= 999));
  assert.ok(calls.find((call) => call.table === 'profissionais' && call.single).filters.some(([field, value]) => field === 'auth_id' && value === 'sessao-1'));
  assert.ok(calls.filter((call) => call.table === 'passagens_plantao').every((call) => call.filters.length === 1 && call.filters[0][1] === patient.id));
});

for (const [table, label] of [['passagens_plantao','passagens'], ['itens_checklist','itens'], ['pendencias','pendências'], ['confirmacoes_checklist','confirmações'], ['profissionais','nomes']]) {
  test('interrompe relatório se uma página posterior de ' + table + ' falhar', async () => {
    const { carregar } = mock({ failure: (call) => call.table === table && call.start === 37 ? new Error('detalhe interno de teste') : null });
    await assert.rejects(carregar(patient.id), (err) => new RegExp(label).test(String(err)) && !String(err).includes('detalhe interno'));
  });
}

test('interrompe relatório se resposta paginada contradiz a contagem', async () => {
  const { carregar } = mock({ failure: (call) => call.table === 'itens_checklist' && call.start === 37 ? { data: [], count: null } : null });
  await assert.rejects(carregar(patient.id), /itens de checklist/);
});

test('interrompe relatório se uma página posterior contém chave já emitida', async () => {
  const { carregar, rows } = mock({ failure: (call) => call.table === 'itens_checklist' && call.start === 37 ? { data: [rows.itens_checklist[0]], count: null } : null });
  await assert.rejects(carregar(patient.id), /itens de checklist/);
});

test('falha de sessão, migração ausente, perfil inativo, paciente negado e troca da sessão bloqueiam a coleta', async () => {
  const cases = [
    [{ user: () => ({ error: { message: 'JWT inválido' } }) }, /Entre novamente/],
    [{ rpc: { error: { message: 'função indisponível' } } }, /histórico completo/],
    [{ rpc: { data: false } }, /histórico completo/],
    [{ user: () => ({ id: 'outro-usuario' }) }, /perfil profissional/],
    [{ failure: (call) => call.table === 'pacientes' ? { error: { code: 'PGRST116' } } : null }, /acesso ao setor/],
    [{ total: 0, user: (attempt) => ({ id: attempt === 1 ? 'sessao-1' : 'sessao-2' }) }, /sessão mudou/],
  ];
  for (const [options, error] of cases) await assert.rejects(mock(options).carregar(patient.id), error);
});

test('prontuário vazio mantém identificação de emissão, sem consultar filhos com lista vazia', async () => {
  const { carregar, calls } = mock({ total: 0 });
  const dados = await carregar(patient.id);
  assert.equal(dados.passagens.length, 0);
  assert.ok(!calls.some((call) => ['itens_checklist', 'pendencias', 'confirmacoes_checklist'].includes(call.table)));
  const html = load()(dados);
  assert.match(html, /Nenhuma passagem de plantão registrada/);
  assert.equal([...html.matchAll(/Data e hora da geração/g)].length, 2);
});

test('formulário desconhecido, valores 0 e false, multilinha, texto extenso e escape em duas seções de emissão', () => {
  const checklistLines = Array.from({ length: 180 }, (_, i) => `LINHA-CUIDADO-${String(i + 1).padStart(3, '0')} teste de quebra de página`);
  const unbroken = 'X'.repeat(1500);
  const dados = {
    paciente: { ...patient, setor: 'Unidade Sintética' },
    passagens: [
      { id: 'a', profissional_id: 'p-1', data_hora: '2026-12-07T16:42:13Z', tipo_ficha: 'obstetrica', ficha: { pa: 0, resposta_booleana: false, intercorrencias: 'PRIMEIRA-LINHA\nSEGUNDA-LINHA', marcadores: ['Marcação A', 'Marcação B'], 'chave<>&': { achado: 'Resultado "composto"' }, frase_longa: 'INICIO-CADEIA ' + unbroken + ' FIM-CADEIA' }, estado_geral: 'Estável', observacao: "Visual <img src=x onerror=alert(1)> à beira d'água", ativo: false, rascunho: true },
      { id: 'b', profissional_id: 'autor', data_hora: '2026-12-07T17:15:00Z', tipo_ficha: '<avaliação especial>', ficha: ['Resposta lista X', 'Resposta lista Y'], ativo: true, rascunho: false },
    ],
    itensChecklist: [
      { id: 'c1', passagem_id: 'a', descricao: checklistLines.join('\n'), prioridade: 'atencao', registrado_por: 'p-1', registrado_em: dates(0), atualizado_em: dates(1), cancelado_em: dates(2), cancelado_por: 'autor' },
      { id: 'c2', passagem_id: 'b', descricao: 'Cuidado completo FIM-CUIDADO', prioridade: 'critico', registrado_por: 'autor', registrado_em: dates(1) },
    ],
    confirmacoes: [{ item_id: 'c2', confirmado_por: 'p-1', confirmado_em: dates(2) }],
    pendencias: [{ id: 'd', passagem_id: 'a', descricao: 'PENDÊNCIA-DE-TESTE', status: 'pendente' }],
    profissionais: [{ id: 'autor', nome: 'Autor de Teste' }, generator],
    geradoPor: generator,
    geradoEm: '2026-12-07T16:52:09Z',
  };
  const html = load()(dados);
  assert.doesNotMatch(html, /<script>|<img/);
  assert.match(html, /Paciente &amp; &lt;script&gt;falso&lt;\/script&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; à beira d&#39;água/);
  assert.match(html, /<dt>PA<\/dt><dd>0<\/dd>/);
  assert.match(html, /<dt>resposta booleana<\/dt><dd>false<\/dd>/);
  assert.match(html, /PRIMEIRA-LINHA\nSEGUNDA-LINHA/);
  assert.match(html, /chave&lt;&gt;&amp;/);
  assert.match(html, /Marcação B/);
  assert.match(html, /Resultado \\\&quot;composto/);
  assert.match(html, /X{1500}/);
  assert.match(html, /Arquivada · Em preenchimento/);
  assert.match(html, /&lt;avaliação especial&gt;/);
  assert.match(html, /Resposta lista Y/);
  assert.match(html, /Cancelado por/);
  assert.match(html, /Recebimento confirmado por/);
  assert.equal([...html.matchAll(/07\/12\/2026, 13:52:09 \(horário de Brasília\)/g)].length, 2);
});

test('revogação do perfil ou do setor durante a coleta bloqueia o PDF', async () => {
  const casos = [
    { rpc: (vez) => ({ data: vez === 1 }) },
    { failure: (call) => call.table === 'pacientes' && call.fields === 'id, setor_id' ? { data: null } : null },
    { failure: (call) => call.table === 'pacientes' && call.fields === 'id, setor_id' ? { data: { id: patient.id, setor_id: 'outro-setor' } } : null },
  ];
  for (const caso of casos) {
    await assert.rejects(mock(caso).carregar(patient.id), /acesso.*mudou|acesso ao setor/);
  }
});
