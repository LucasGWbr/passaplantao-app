const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { transformSync } = require('@babel/core');

function modulo(arquivo, nome, contexto = {}, jsx = false) {
  let source = fs.readFileSync(arquivo, 'utf8').replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?[^\n]*$/gm, '').replace(/^export (default )?/gm, '');
  if (jsx) source = transformSync(source, { configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx'] }).code;
  return vm.runInNewContext(`${source}\n(${nome});`, contexto);
}

function apiInternacoes({ disponibilidade = { data: true }, semCodigo = false } = {}) {
  const chamadas = [];
  let sequencia = 100;
  const supabase = {
    async rpc(nome) { chamadas.push(['rpc', nome]); return disponibilidade; },
    from(tabela) {
      assert.equal(tabela, 'pacientes');
      let dados;
      let id;
      const query = {
        insert(payload) { chamadas.push(['insert', payload]); dados = payload; return query; },
        update(payload) { chamadas.push(['update', payload]); dados = payload; return query; },
        eq(campo, valor) { chamadas.push(['eq', campo, valor]); id = valor; return query; },
        select() { return query; },
        async single() {
          sequencia++;
          return { data: { ...dados, id: id ?? `uuid-${sequencia}`, codigo_internacao: semCodigo ? null : `INT-${sequencia}` } };
        },
      };
      return query;
    },
  };
  return { api: modulo('src/services/api.js', 'pacientesApi', { supabase }), chamadas };
}

const novaInternacao = { identificacao: 'Paciente sintético', cpf: '00000000000', setor_id: 'setor-1', leito_id: 'leito-1' };

test('permite nova internação do mesmo paciente e usa somente o código retornado pelo servidor', async () => {
  const { api, chamadas } = apiInternacoes();
  const anterior = await api.create({ ...novaInternacao, id: 'uuid-forjado', codigo_internacao: 'INT-999' });
  const posterior = await api.create({ ...novaInternacao, leito_id: 'leito-2', codigo_internacao: anterior.codigo_internacao });

  assert.equal(anterior.codigo_internacao, 'INT-101');
  assert.equal(posterior.codigo_internacao, 'INT-102');
  assert.notEqual(posterior.id, anterior.id);
  assert.deepEqual(chamadas.map(([acao]) => acao), ['rpc', 'insert', 'rpc', 'insert']);
  assert.equal(chamadas[0][1], 'pp_internacoes_disponiveis');
  for (const [, payload] of chamadas.filter(([acao]) => acao === 'insert')) {
    assert.equal(payload.cpf, novaInternacao.cpf);
    assert.equal(payload.identificacao, novaInternacao.identificacao);
    assert.equal(payload.ativo, true);
    assert.equal(payload.data_alta, null);
    assert.ok(!Object.hasOwn(payload, 'id') && !Object.hasOwn(payload, 'codigo_internacao'));
  }
});

test('recusa criação sem migração antes de gravar e exige retorno do código para confirmar o cadastro', async () => {
  for (const disponibilidade of [{ data: false }, { error: { code: 'PGRST202' } }]) {
    const { api, chamadas } = apiInternacoes({ disponibilidade });
    await assert.rejects(api.create(novaInternacao), /cadastro de internações está indisponível.*suporte/);
    assert.deepEqual(chamadas, [['rpc', 'pp_internacoes_disponiveis']]);
  }

  const { api } = apiInternacoes({ semCodigo: true });
  await assert.rejects(api.create(novaInternacao), /Não foi possível confirmar o ID de internação/);
});

test('edição usa a chave interna e preserva o código e os dados opcionais omitidos', async () => {
  const { api, chamadas } = apiInternacoes();
  await api.update('uuid-original', { identificacao: ' Atualizado ', leito_id: 'leito-2', codigo_internacao: 'INT-999', ativo: true, cpf: null });
  assert.deepEqual(chamadas[1], ['eq', 'id', 'uuid-original']);
  assert.deepEqual(Object.entries(chamadas[0][1]), [
    ['identificacao', 'Atualizado'], ['leito_id', 'leito-2'], ['cpf', null],
  ]);
});

const util = modulo('src/utils/internacao.js', '{ filtrarInternacoes, codigoInternacao, dadosPessoaisParaInternacao, CODIGO_INTERNACAO_INDISPONIVEL, AVISO_MIGRACAO_INTERNACAO }');

test('busca pode localizar pelo ID público, nome ou leito sem mostrar o UUID como código', () => {
  const dados = [
    { id: 'uuid-secreto-a', identificacao: 'Mesmo paciente', codigo_internacao: 'INT-150', leito: '12-A' },
    { id: 'uuid-secreto-b', identificacao: 'Mesmo paciente', codigo_internacao: 'INT-180', leito: '12-B' },
    { id: 'uuid-secreto-c', identificacao: 'Registro legado', codigo_internacao: null, leito: '20' },
  ];
  assert.equal(util.filtrarInternacoes(dados, '  int-180  ')[0].id, dados[1].id);
  assert.equal(util.filtrarInternacoes(dados, 'mesmo PACIENTE').length, 2);
  assert.equal(util.filtrarInternacoes(dados, '12-a')[0].id, dados[0].id);
  assert.equal(util.filtrarInternacoes(dados, dados[0].id).length, 0);
  assert.equal(util.codigoInternacao(dados[2]), null);
});

const React = { Fragment: 'Fragment', createElement: (tipo, props, ...filhos) => ({ tipo, props: props ?? {}, filhos }) };
const elementos = Object.fromEntries(['View', 'Text', 'TextInput', 'FlatList', 'FormScrollView', 'SafeAreaView', 'TouchableOpacity', 'ActivityIndicator', 'Pressable', 'Modal', 'RefreshControl', 'EstadoBadge', 'CabecalhoApp', 'NavegacaoInferior', 'ChevronLeft', 'ChevronDown', 'ArrowDown', 'History', 'Ellipsis', 'SquarePen', 'Plus', 'FileDown'].map((tipo) => [tipo, tipo]));

function localizar(arvore, condicao) {
  if (!arvore || typeof arvore !== 'object') return null;
  if (condicao(arvore)) return arvore;
  return (arvore.filhos ?? []).map((filho) => localizar(filho, condicao)).find(Boolean) ?? null;
}

function texto(arvore) {
  return arvore && typeof arvore === 'object' ? arvore.filhos.map(texto).join('') : String(arvore ?? '');
}

const contextoTela = {
  ...elementos, ...util, React, space: {}, radius: {}, shadow: {}, useRegistroAtual: () => ({ registroId: () => undefined, marcarRegistro() {} }), StyleSheet: { create: (estilos) => estilos },
  useTema: (criarEstilos) => ({ colors: {}, estilos: criarEstilos({}) }),
};

test('readmissão preserva dados pessoais e exige um leito para um novo registro', async () => {
  const paciente = {
    ...novaInternacao, id: 'uuid-anterior', codigo_internacao: 'INT-100', ativo: false,
    data_nascimento: '1980-01-01', nome_mae: 'Nome fictício', genero: 'Outro',
    data_alta: '2026-12-01T14:00:00Z', nivel_dependencia: 'Intensivo', prontuario: 'atendimento-anterior',
  };
  const dadosPessoais = [
    ['cpf', paciente.cpf], ['data_nascimento', paciente.data_nascimento],
    ['nome_mae', paciente.nome_mae], ['genero', paciente.genero],
  ];
  const rotas = [];
  const detalhes = modulo('src/screens/PacienteDetalhesScreen.js', 'PacienteDetalhesScreen', {
    ...contextoTela,
    ...modulo('src/utils/continuidade.js', '{ selecionarContinuidade, criticosAnteriores, idadePaciente }'),
    useEffect: () => {}, useAuth: () => ({ profissional: {} }), useWindowDimensions: () => ({ width: 390 }), normalizarFuncaoFormulario: () => null,
    Platform: { OS: 'ios' }, useSafeAreaInsets: () => ({}), useState: (valor) => [valor, () => {}],
    useRef: (current) => ({ current }), useCallback: (fn) => fn, useFocusEffect: () => {},
    avaliacaoMaisRecente: modulo('src/utils/perfilFormulario.js', 'avaliacaoMaisRecente'),
  }, true);
  const consulta = detalhes({ route: { params: { paciente } }, navigation: { navigate: (...args) => rotas.push(args) } });
  const cabecalho = localizar(consulta, (elemento) => elemento.tipo === 'FlatList').props.ListHeaderComponent();
  localizar(cabecalho, (elemento) => elemento.tipo === 'TouchableOpacity' && texto(elemento) === 'Nova internação deste paciente').props.onPress();
  const [tela, params] = rotas[0];
  assert.equal(tela, 'PacienteForm');
  assert.equal(params.setor.id, paciente.setor_id);
  assert.equal(params.identificacaoInicial, paciente.identificacao);
  assert.deepEqual(Object.keys(params).sort(), ['dadosPessoaisIniciais', 'identificacaoInicial', 'setor']);
  assert.deepEqual(Object.entries(params.dadosPessoaisIniciais), dadosPessoais);

  const estados = [];
  const guardas = [];
  const operacoes = [];
  let indice = 0;
  let indiceRef = 0;
  let iniciou = false;
  const novoLeito = { id: 'novo-leito', identificacao: 'L-03' };
  const criada = { id: 'uuid-novo', codigo_internacao: 'INT-101' };
  const formulario = modulo('src/screens/PacienteFormScreen.js', 'PacienteFormScreen', {
    ...contextoTela,
    Keyboard: { dismiss() {} },
    Alert: { alert: (...args) => operacoes.push(['alerta', ...args]) },
    pacientesApi: { create: async (payload) => { operacoes.push(['criar', payload]); return criada; } },
    leitosApi: { listLivresBySetor: async (setor, id) => { operacoes.push(['leitos', setor, id]); return [novoLeito]; } },
    useEffect: (fn) => { if (!iniciou) fn(); },
    useState: (valor) => {
      const atual = indice++;
      if (!iniciou) estados[atual] = valor;
      return [estados[atual], (novoValor) => { estados[atual] = novoValor; }];
    },
    useRef: (current) => {
      const atual = indiceRef++;
      if (!iniciou) guardas[atual] = { current };
      return guardas[atual];
    },
  }, true);
  const renderForm = () => {
    indice = 0;
    indiceRef = 0;
    const paramsForm = { ...params, dadosPessoaisIniciais: { ...paciente, ...params.dadosPessoaisIniciais } };
    const arvore = formulario({ route: { params: paramsForm }, navigation: { setOptions() {}, replace: (...args) => operacoes.push(['navegar', ...args]) } });
    iniciou = true;
    return arvore;
  };
  const salvar = (arvore) => localizar(arvore, (elemento) => elemento.tipo === 'TouchableOpacity' && texto(elemento) === 'Salvar nova internação').props.onPress;
  const inicial = renderForm();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(texto(inicial), /Gerado automaticamente ao salvar/);
  assert.match(texto(inicial), /Dados pessoais reaproveitados: CPF, data de nascimento, nome da mãe, gênero/);
  assert.doesNotMatch(texto(inicial), /INT-100/);
  await salvar(renderForm())();
  assert.ok(operacoes.some(([acao]) => acao === 'alerta'));
  assert.ok(!operacoes.some(([acao]) => acao === 'criar'));
  assert.deepEqual(operacoes[0], ['leitos', paciente.setor_id, null]);

  const seletor = localizar(renderForm(), (elemento) => elemento.tipo === 'FlatList');
  seletor.props.renderItem({ item: novoLeito }).props.onPress();
  const salvarSelecionado = salvar(renderForm());
  await Promise.all([salvarSelecionado(), salvarSelecionado()]);
  const cadastros = operacoes.filter(([acao]) => acao === 'criar');
  assert.equal(cadastros.length, 1);
  assert.deepEqual(Object.entries(cadastros[0][1]), [
    ...dadosPessoais,
    ['identificacao', paciente.identificacao], ['leito_id', novoLeito.id], ['setor_id', paciente.setor_id],
  ]);
  const navegacao = operacoes.find(([acao]) => acao === 'navegar');
  assert.equal(navegacao[1], 'PacienteDetalhes');
  assert.equal(navegacao[2].paciente, criada);
});
