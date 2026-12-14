const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const { transformSync } = require(process.cwd() + '/node_modules/@babel/core');
const jsx = require.resolve(process.cwd() + '/node_modules/@babel/plugin-transform-react-jsx');
const flat = (data) => JSON.parse(JSON.stringify(data));

function load(file, returned, scope = {}, transform = false) {
  let source = fs.readFileSync(file, 'utf8').replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?[^\n]*$/gm, '').replace(/^export (default )?/gm, '');
  if (transform) source = transformSync(source, { babelrc: false, configFile: false, plugins: [jsx] }).code;
  return vm.runInNewContext(source + '\n(' + returned + ')', scope);
}

const records = [
  { id: 'id-privado-novo', codigo_internacao: 'INT-256', identificacao: 'Dado sintético', leito: 'A-02', ativo: true, checklistPendente: { total: 1, criticos: 0 } },
  { id: 'id-privado-antigo', codigo_internacao: 'INT-7', identificacao: 'Dado sintético', leito: 'A-01', ativo: false },
  { id: 'id-privado-legado', identificacao: 'João fictício', leito: 'B-22', ativo: false },
];

function elements(tree, type) {
  if (Array.isArray(tree)) return tree.flatMap((child) => elements(child, type));
  if (!tree || typeof tree !== 'object') return [];
  return [...(tree.type === type ? [tree] : []), ...elements(tree.children, type)];
}
function strings(tree) {
  if (Array.isArray(tree)) return tree.map(strings).join('');
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
  return tree?.children ? strings(tree.children) : '';
}

test('lista abre a chave interna correta em reinternações homônimas e apresenta nome antes de código e leito', async () => {
  const util = load('src/utils/internacao.js', '{ codigoInternacao, filtrarInternacoes, CODIGO_INTERNACAO_INDISPONIVEL, AVISO_MIGRACAO_INTERNACAO }');
  const { temas, fontes, marca, space, radius, shadow } = load('src/theme.js', '{ temas, fontes, marca, space, radius, shadow }');
  let colors = temas.branco;
  const hooks = [];
  const scopes = ['View','Text','TextInput','FlatList','KeyboardAvoidingView','TouchableOpacity','Pressable','RefreshControl','EstadoBadge','Marca','AvatarPerfil','SafeAreaView','CabecalhoApp','NavegacaoInferior','Sun','Building2','CheckCheck','CircleAlert','SquarePen','CircleDashed','Plus','Search','FileCheck2'];
  const calls = [];
  let cursor = 0;
  let focus;
  const screen = load('src/screens/PacientesScreen.js', 'PacientesScreen', {
    ...util,
    ...load('src/utils/continuidade.js', '{ selecionarContinuidade, idadePaciente, horarioRegistro }'),
    useWindowDimensions: () => ({ width: 390 }), normalizarFuncaoFormulario: () => 'enfermeiro', useAuth: () => ({ profissional: { id: 'autor' } }),
    ...Object.fromEntries(scopes.map((name) => [name, name])),
    React: { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }) },
    useRegistroAtual: () => ({ registroId: () => undefined, marcarRegistro() {} }), StyleSheet: { create: (styles) => styles },
    useTema: (criarEstilos) => ({ colors, estilos: criarEstilos(colors) }),
    fontes, marca, space, radius, shadow,
    estadoVisual: () => ({ cor: 'cor' }), formatData: () => 'data de teste',
    useSafeAreaInsets: () => ({ bottom: 0 }),
    useHeaderHeight: () => 88,
    Keyboard: { dismiss() {} },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useFocusEffect: (fn) => { focus = fn; },
    useState(initial) {
      const slot = cursor++;
      if (!(slot in hooks)) hooks[slot] = initial;
      return [hooks[slot], (value) => { hooks[slot] = typeof value === 'function' ? value(hooks[slot]) : value; }];
    },
    pacientesApi: {
      async listBySetor(id, filter) {
        assert.equal(id, 'setor-1');
        calls.push(['listar', filter]);
        return records.filter((record) => filter === 'todos' || record.ativo === (filter === 'ativos'));
      },
    },
  }, true);
  function render() {
    cursor = 0;
    return elements(screen({
      route: { params: { setor: { id: 'setor-1' } } },
      navigation: { navigate: (...args) => calls.push(args) },
    }), 'FlatList')[0].props;
  }
  const findButton = (header, title) => elements(header, 'TouchableOpacity').find((node) => strings(node) === title);
  const search = (text) => elements(render().ListHeaderComponent, 'TextInput')[0].props.onChangeText(text);
  render();
  focus();
  await new Promise(setImmediate);
  let view = render();
  assert.deepEqual(view.data, [records[0]]);
  let line = view.renderItem({ item: records[0] });
  assert.match(strings(line), /^Dado sintéticoINT-256A-02/);
  for (colors of [temas.branco, temas.escuro]) {
    const textos = elements(render().renderItem({ item: records[0] }), 'Text');
    const [nome, codigo, leito] = textos;
    assert.equal(nome.props.accessibilityRole, 'header');
    assert.equal(nome.props.style.color, colors.text);
    assert.ok(nome.props.style.fontSize > codigo.props.style.fontSize);
    assert.ok(nome.props.style.fontSize > leito.props.style.fontSize);
  }
  findButton(view.ListHeaderComponent, 'Todas').props.onPress();
  render(); focus(); await new Promise(setImmediate);
  search(' int-7 ');
  view = render();
  assert.equal(view.data.length, 1);
  assert.equal(view.data[0].id, 'id-privado-antigo');
  line = view.renderItem({ item: view.data[0] });
  assert.match(strings(line), /^Dado sintéticoINT-7A-01/);
  line.props.onPress();
  assert.equal(calls.at(-1)[0], 'PacienteDetalhes');
  assert.equal(calls.at(-1)[1].paciente.id, 'id-privado-antigo');
  search('DADO SINTÉTICO');
  assert.equal(render().data.length, 2);
  search('b-22');
  view = render();
  assert.equal(view.data[0].id, 'id-privado-legado');
  assert.match(strings(view.renderItem({ item: view.data[0] })), /^João fictícioID de internação indisponívelB-22/);
  assert.match(strings(view.ListHeaderComponent), /Entre em contato com o suporte/);
  search('id-privado-antigo');
  assert.equal(render().data.length, 0);
});

test('a nova internação exclui todos os leitos ocupados; edição mantém o próprio na lista', async () => {
  const stored = {
    leitos: [
      { id: 'l1', setor_id: 's1', ativo: true, identificacao: 'A-01' },
      { id: 'l2', setor_id: 's1', ativo: true, identificacao: 'A-02' },
      { id: 'desativado', setor_id: 's1', ativo: false, identificacao: 'A-03' },
      { id: 'outro', setor_id: 's2', ativo: true, identificacao: 'A-01' },
    ],
    pacientes: [
      { id: 'antigo', leito_id: 'l2', setor_id: 's1', ativo: false },
      { id: 'ocupante', leito_id: 'l1', setor_id: 's1', ativo: true },
    ],
  };
  const supabase = { from(table) {
    let data = stored[table];
    return {
      select() { return this; },
      eq(column, value) { data = data.filter((row) => row[column] === value); return this; },
      order() { return this; },
      then(resolve, reject) { return Promise.resolve({ data }).then(resolve, reject); },
    };
  } };
  const api = load('src/services/api.js', 'leitosApi', { supabase });
  assert.deepEqual(flat(await api.listLivresBySetor('s1')).map(({ id }) => id), ['l2']);
  assert.deepEqual(flat(await api.listLivresBySetor('s1', 'ocupante')).map(({ id }) => id), ['l1', 'l2']);
});

test('uma falha lançada no preflight não dispara gravação e edição só limpa opcional explicitamente vazio', async () => {
  let insert = 0;
  const missing = { rpc: async () => { throw new Error('Falha de rede'); }, from() { insert++; } };
  const createApi = load('src/services/api.js', 'pacientesApi', { supabase: missing });
  await assert.rejects(createApi.create({ identificacao: 'Teste', setor_id: 's1', leito_id: 'l1' }), /Falha de rede/);
  assert.equal(insert, 0);
  let payload;
  let usedId;
  const supabase = { from() {
    return {
      update(value) { payload = value; return this; },
      eq(field, value) { assert.equal(field, 'id'); usedId = value; return this; },
      select() { return this; },
      single() { return { data: { codigo_internacao: 'INT-9', leito_detalhe: { identificacao: 'Leito escolhido' } } }; },
    };
  } };
  const updateApi = load('src/services/api.js', 'pacientesApi', { supabase });
  const response = await updateApi.update('id-da-internacao', { identificacao: ' Mesmo paciente ', leito_id: 'l1', prontuario: ' ', nome_mae: ' Nome sintético ', codigo_internacao: 'falso' });
  assert.deepEqual(flat(payload), { identificacao: 'Mesmo paciente', leito_id: 'l1', prontuario: null, nome_mae: 'Nome sintético' });
  assert.equal(response.codigo_internacao, 'INT-9');
  assert.equal(usedId, 'id-da-internacao');
});
