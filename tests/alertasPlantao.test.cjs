const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { transformSync } = require('@babel/core');

const FORA_DA_JANELA = { ativo: false, janela_id: null, inicio_turno: null, fim_turno: null, pendentes: [] };
const JANELA = {
  ativo: true,
  janela_id: '2026-12-07T22:00:00Z',
  inicio_turno: '2026-12-07T10:00:00Z',
  fim_turno: '2026-12-07T22:00:00Z',
  pendentes: [
    { id: 'paciente-a', codigo_internacao: 'INT-21', identificacao: 'Paciente de teste A', leito: '12', setor: 'Clínica', tem_rascunho: true },
    { id: 'paciente-b', codigo_internacao: 'INT-22', identificacao: 'Paciente de teste B', leito: null, setor: 'UTI', tem_rascunho: false },
  ],
};

function carregar(caminho, nome, contexto, jsx = false) {
  let codigo = fs.readFileSync(caminho, 'utf8').replace(/^import .*$/gm, '').replace(/^export (default )?/gm, '');
  if (jsx) codigo = transformSync(codigo, { configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx'] }).code;
  return vm.runInNewContext(`${codigo}\n${nome};`, contexto);
}

test('consulta a janela no Supabase com cancelamento e distingue falhas de uma janela sem pendências', async () => {
  const chamadas = [];
  let resultado = { data: FORA_DA_JANELA };
  const buscar = carregar('src/services/alertasPlantao.js', 'buscarAlertaPlantao', { supabase: {
    rpc(nome) {
      chamadas.push(nome);
      return { abortSignal(signal) { chamadas.push(signal); return Promise.resolve(resultado); } };
    },
  } });
  const { signal } = new AbortController();

  assert.equal(await buscar(signal), FORA_DA_JANELA);
  assert.deepEqual(chamadas, ['pp_alertas_fim_plantao', signal]);
  resultado = { data: JANELA };
  assert.equal(await buscar(signal), JANELA);

  for (const invalido of [
    { error: { code: '42501', message: 'detalhe interno' } },
    { data: null },
    { data: { ...JANELA, pendentes: [{ ...JANELA.pendentes[0], codigo_internacao: undefined }] } },
    { data: { ...JANELA, pendentes: [{ ...JANELA.pendentes[0], tem_rascunho: null }] } },
  ]) {
    resultado = invalido;
    await assert.rejects(buscar(signal), { message: 'Não foi possível verificar as pendências do plantão.' });
  }
});

const React = { createElement: (tipo, props, ...filhos) => ({ tipo, props: props ?? {}, filhos }), Fragment: 'Fragment' };

function encontrar(elemento, teste) {
  if (elemento == null || typeof elemento !== 'object') return null;
  if (teste(elemento)) return elemento;
  for (const filho of elemento.filhos ?? []) {
    const achado = encontrar(filho, teste);
    if (achado) return achado;
  }
  return null;
}

function texto(elemento) {
  return elemento && typeof elemento === 'object' ? elemento.filhos.map(texto).join('') : String(elemento ?? '');
}

function doTipo(arvore, tipo) {
  return encontrar(arvore, (elemento) => elemento.tipo === tipo);
}

function botao(arvore, rotulo) {
  return encontrar(arvore, (elemento) => elemento.props.accessibilityRole === 'button' && texto(elemento) === rotulo);
}

function montarComponente(buscarAlertaPlantao, estadoInicial = 'active') {
  const estados = [];
  const efeitos = [];
  const referencias = [];
  const atualizacoesTardias = [];
  const timers = new Map();
  let listener;
  let desmontado = false;
  let inicializado = false;
  let proximoTimer = 0;
  let cursorEstado = 0;
  let cursorRef = 0;

  const AppState = {
    currentState: estadoInicial,
    addEventListener(tipo, callback) {
      assert.equal(tipo, 'change');
      listener = callback;
      return { remove() { listener = null; } };
    },
  };
  const medias = { View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', FlatList: 'FlatList', Modal: 'Modal', SafeAreaView: 'SafeAreaView' };
  const Componente = carregar('src/components/AlertaPlantao.js', 'AlertaPlantao', {
    ...medias, React, AppState, buscarAlertaPlantao, AbortController,
    StyleSheet: { create: (estilos) => estilos }, fontes: {}, radius: {}, space: {},
    useTema: (criarEstilos) => ({ estilos: criarEstilos({}) }),
    setInterval(callback, ms) { timers.set(++proximoTimer, { callback, ms }); return proximoTimer; },
    clearInterval(id) { timers.delete(id); },
    useEffect(efeito) { if (!inicializado) efeitos.push(efeito); },
    useState(inicial) {
      const indice = cursorEstado++;
      if (!inicializado) estados[indice] = inicial;
      return [estados[indice], (valor) => {
        if (desmontado) atualizacoesTardias.push(valor);
        estados[indice] = typeof valor === 'function' ? valor(estados[indice]) : valor;
      }];
    },
    useRef(inicial) {
      const indice = cursorRef++;
      if (!inicializado) referencias[indice] = { current: inicial };
      return referencias[indice];
    },
  }, true);
  const limpezas = [];

  return {
    render() {
      cursorEstado = 0;
      cursorRef = 0;
      const arvore = Componente({ usuarioId: 'sessao-a' });
      if (!inicializado) {
        inicializado = true;
        limpezas.push(...efeitos.map((efeito) => efeito()));
      }
      return arvore;
    },
    estadoApp(estado) { AppState.currentState = estado; listener?.(estado); },
    tick() { for (const { callback, ms } of timers.values()) { assert.equal(ms, 60_000); callback(); } },
    desmontar() { desmontado = true; limpezas.forEach((limpar) => limpar()); },
    atualizacoesTardias,
  };
}

const aposConsulta = () => new Promise((resolve) => setImmediate(resolve));

test('detecta a janela no timer e reavalia no retorno, sem repetir após Entendi no mesmo período em primeiro plano', async () => {
  let chamadas = 0;
  let resposta = FORA_DA_JANELA;
  const tela = montarComponente(async () => { chamadas++; return resposta; });

  tela.render();
  await aposConsulta();
  assert.equal(chamadas, 1);
  assert.equal(tela.render(), null);

  resposta = JANELA;
  tela.tick();
  await aposConsulta();
  const modal = tela.render();
  assert.equal(modal.tipo, 'Modal');
  assert.match(texto(modal), /19:00 · horário de Brasília/);
  assert.match(texto(modal), /2 pacientes sem passagem finalizada/);
  const { data, renderItem } = doTipo(modal, 'FlatList').props;
  assert.match(texto(renderItem({ item: data[0] })), /Paciente de teste AINT-21Clínica · Leito 12Rascunho/);
  assert.match(texto(renderItem({ item: data[1] })), /Paciente de teste BINT-22UTI · Sem leito informadoSem registro/);

  botao(modal, 'Entendi').props.onPress();
  tela.tick();
  await aposConsulta();
  assert.equal(chamadas, 3);
  assert.equal(tela.render(), null);

  tela.estadoApp('background');
  tela.tick();
  assert.equal(chamadas, 3);
  tela.estadoApp('active');
  await aposConsulta();
  assert.equal(chamadas, 4);
  assert.equal(tela.render().tipo, 'Modal');

  tela.estadoApp('active');
  assert.equal(chamadas, 4);
  resposta = FORA_DA_JANELA;
  tela.tick();
  await aposConsulta();
  assert.equal(tela.render(), null);
  tela.desmontar();
});

test('evita consultas sobrepostas, cancela ao sair e ignora resultados recebidos após logout', async () => {
  const consultas = [];
  const tela = montarComponente((signal) => new Promise((resolver) => consultas.push({ signal, resolver })), 'background');
  tela.render();
  tela.tick();
  assert.equal(consultas.length, 0);

  tela.estadoApp('active');
  tela.tick();
  assert.equal(consultas.length, 1);
  tela.estadoApp('background');
  assert.equal(consultas[0].signal.aborted, true);
  tela.estadoApp('active');
  assert.equal(consultas.length, 1);
  consultas[0].resolver(JANELA);
  await aposConsulta();
  assert.equal(consultas.length, 2);
  assert.equal(tela.render(), null);

  tela.desmontar();
  assert.equal(consultas[1].signal.aborted, true);
  consultas[1].resolver(JANELA);
  await aposConsulta();
  assert.deepEqual(tela.atualizacoesTardias, []);
  tela.tick();
  tela.estadoApp('background');
  tela.estadoApp('active');
  assert.equal(consultas.length, 2);
});

test('exibe erro acessível e permite repetir a leitura até mostrar a janela válida', async () => {
  let resolverTentativa;
  let chamadas = 0;
  const tela = montarComponente(() => {
    if (++chamadas === 1) return Promise.reject(new Error('Não foi possível verificar as pendências do plantão.'));
    return new Promise((resolver) => { resolverTentativa = resolver; });
  });

  tela.render();
  await aposConsulta();
  const falha = tela.render();
  assert.equal(falha.tipo, 'SafeAreaView');
  assert.match(texto(encontrar(falha, (elemento) => elemento.props.accessibilityRole === 'alert')), /Não foi possível verificar/);
  botao(falha, 'Tentar novamente').props.onPress();
  assert.equal(botao(tela.render(), 'Verificando…').props.disabled, true);
  tela.tick();
  assert.equal(chamadas, 2);

  resolverTentativa(JANELA);
  await aposConsulta();
  assert.equal(tela.render().tipo, 'Modal');
  assert.doesNotMatch(texto(tela.render()), /Não foi possível/);
  tela.desmontar();
});

test('remove os dados antigos ao falhar e reexibe somente um alerta ainda não reconhecido', async () => {
  let falhar = false;
  const tela = montarComponente(async () => {
    if (falhar) throw new Error('Não foi possível verificar as pendências do plantão.');
    return JANELA;
  });
  tela.render();
  await aposConsulta();
  assert.equal(tela.render().tipo, 'Modal');

  falhar = true;
  tela.tick();
  await aposConsulta();
  assert.equal(doTipo(tela.render(), 'FlatList'), null);
  assert.equal(tela.render().tipo, 'SafeAreaView');

  falhar = false;
  botao(tela.render(), 'Tentar novamente').props.onPress();
  await aposConsulta();
  assert.equal(tela.render().tipo, 'Modal');
  botao(tela.render(), 'Entendi').props.onPress();

  falhar = true;
  tela.tick();
  await aposConsulta();
  assert.equal(tela.render().tipo, 'SafeAreaView');
  falhar = false;
  botao(tela.render(), 'Tentar novamente').props.onPress();
  await aposConsulta();
  assert.equal(tela.render(), null);
  tela.desmontar();
});

test('mostra novo paciente no mesmo turno após confirmar que todas as pendências anteriores foram resolvidas', async () => {
  let resposta = { ...JANELA, pendentes: [JANELA.pendentes[0]] };
  const tela = montarComponente(async () => resposta);
  tela.render();
  await aposConsulta();
  assert.equal(tela.render().tipo, 'Modal');

  resposta = { ...JANELA, pendentes: [] };
  tela.tick();
  await aposConsulta();
  assert.equal(tela.render(), null);

  resposta = { ...JANELA, pendentes: [JANELA.pendentes[1]] };
  tela.tick();
  await aposConsulta();
  assert.equal(doTipo(tela.render(), 'FlatList').props.data[0].id, JANELA.pendentes[1].id);
  tela.desmontar();
});

test('monta o alerta somente em sessão autenticada e usa identidade distinta ao trocar de usuário', () => {
  let auth = { loading: false, session: null };
  const telas = Object.fromEntries([
    'LoginScreen', 'SetoresScreen', 'PacientesScreen', 'PacienteDetalhesScreen', 'NovaPassagemScreen',
    'PacienteFormScreen', 'LeitosScreen', 'AdministracaoScreen', 'FuncionariosScreen', 'PerfilScreen',
  ].map((nome) => [nome, nome]));
  const Navegador = carregar('src/navigation/AppNavigator.js', 'AppNavigator', {
    ...telas, RegistroAtualProvider: 'RegistroAtualProvider', React, View: 'View', ActivityIndicator: 'ActivityIndicator', AlertaPlantao: 'AlertaPlantao',
    useTema: () => ({ colors: {} }), fontes: {},
    NavigationContainer: 'NavigationContainer', DefaultTheme: { colors: {} },
    createNativeStackNavigator: () => ({ Navigator: 'Navigator', Screen: 'Screen' }), useAuth: () => auth,
  }, true);

  assert.equal(doTipo(Navegador(), 'AlertaPlantao'), null);
  auth = { loading: true, session: { user: { id: 'a' } } };
  assert.equal(doTipo(Navegador(), 'AlertaPlantao'), null);
  auth.loading = false;
  const autenticado = Navegador();
  assert.equal(doTipo(autenticado, 'AlertaPlantao').props.key, 'a');
  const chaves = autenticado.filhos.filter((filho) => filho && typeof filho === 'object')
    .map((filho) => filho.props.key).filter((chave) => chave != null);
  assert.equal(new Set(chaves).size, chaves.length, 'Provider e alerta irmãos devem usar chaves distintas');
  const stack = doTipo(autenticado, 'Navigator');
  assert.equal(stack.props.screenOptions.headerBackground, undefined,
    'Background customizado reserva altura de cabeçalho no native-stack mesmo com headerShown false');
  for (const nome of ['Setores', 'Pacientes', 'PacienteDetalhes']) {
    const tela = stack.filhos[0].filhos.find((filho) => filho?.props?.name === nome);
    assert.equal(tela.props.options.headerShown, false);
  }
  auth.session = { user: { id: 'b' } };
  assert.equal(doTipo(Navegador(), 'AlertaPlantao').props.key, 'b');
});
