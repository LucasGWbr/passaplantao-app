const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const babel = require(process.cwd() + '/node_modules/@babel/core');
const jsx = require.resolve(process.cwd() + '/node_modules/@babel/plugin-transform-react-jsx');

function source(file) {
  return fs.readFileSync(file, 'utf8').replace(/^import .*;$/gm, '').replace(/^export (default )?/gm, '');
}

const inactive = { ativo: false, janela_id: null, inicio_turno: null, fim_turno: null, pendentes: [] };
const turn = (date, morning, pending = []) => ({
  ativo: true,
  janela_id: date + (morning ? 'T10:00:00+00:00' : 'T22:00:00+00:00'),
  inicio_turno: morning ? '2026-12-06T22:00:00+00:00' : date + 'T10:00:00+00:00',
  fim_turno: date + (morning ? 'T10:00:00+00:00' : 'T22:00:00+00:00'),
  pendentes: pending,
});
const withoutDraft = { id: 'a', codigo_internacao: 'INT-103', identificacao: 'Paciente A', leito: '1', setor: 'Setor A', tem_rascunho: false };
const draft = { id: 2, codigo_internacao: 'INT-104', identificacao: 'Paciente B', leito: null, setor: null, tem_rascunho: true };
const evening = turn('2026-12-07', false, [withoutDraft, draft]);
const morning = turn('2026-12-07', true, [draft]);

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function rpcWith(results) {
  const calls = [];
  const supabase = { rpc(name) {
    const response = results.shift();
    const call = { name };
    calls.push(call);
    if (response === undefined) throw new Error('Resposta de teste não configurada');
    if (response instanceof Error) throw response;
    const request = Promise.resolve(response);
    request.abortSignal = (signal) => { call.signal = signal; return request; };
    return request;
  } };
  const service = vm.runInNewContext(source('src/services/alertasPlantao.js') + '\nbuscarAlertaPlantao', { supabase });
  return { service, calls };
}

function all(node, predicate) {
  if (Array.isArray(node)) return node.flatMap((child) => all(child, predicate));
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...all(node.children, predicate)];
}

function strings(node) {
  if (Array.isArray(node)) return node.map(strings).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return node?.children ? strings(node.children) : '';
}

const uiCode = babel.transformSync(source('src/components/AlertaPlantao.js'), {
  babelrc: false, configFile: false, plugins: [jsx],
}).code;

function component(responses, initialState = 'active') {
  let cursor, cleanup, listener, interval;
  let removed = false;
  let cleared = false;
  const hooks = [];
  const pendingEffects = [];
  const calls = [];
  const keys = ['FlatList', 'Modal', 'Text', 'TouchableOpacity', 'View', 'SafeAreaView'];
  const AlertaPlantao = vm.runInNewContext(uiCode + '\nAlertaPlantao', {
    ...Object.fromEntries(keys.map((key) => [key, key])),
    React: { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }) },
    StyleSheet: { create: (styles) => styles }, AbortController,
    useTema: (criarEstilos) => ({ estilos: criarEstilos({}) }),
    fontes: {}, radius: {}, space: {},
    AppState: {
      currentState: initialState,
      addEventListener(type, handler) {
        assert.equal(type, 'change'); listener = handler;
        return { remove() { removed = true; } };
      },
    },
    setInterval(handler, duration) { assert.equal(duration, 60_000); interval = handler; return 13; },
    clearInterval(value) { assert.equal(value, 13); cleared = true; },
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = initial;
      return [hooks[index], (next) => { hooks[index] = typeof next === 'function' ? next(hooks[index]) : next; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = { current: initial };
      return hooks[index];
    },
    useEffect(effect) {
      const index = cursor++;
      if (!(index in hooks)) { hooks[index] = true; pendingEffects.push(effect); }
    },
    buscarAlertaPlantao(signal) {
      calls.push(signal);
      const response = responses.shift();
      if (response === undefined) throw new Error('Resposta de teste não configurada');
      return response instanceof Error ? Promise.reject(response) : Promise.resolve(response);
    },
  });
  function render() { cursor = 0; return AlertaPlantao({ usuarioId: 'teste-1' }); }
  render();
  cleanup = pendingEffects[0]();
  return {
    calls, render,
    change: (state) => listener(state),
    poll: () => interval(),
    modal: () => all(render(), (node) => node.type === 'Modal')[0],
    lista: () => all(render(), (node) => node.type === 'FlatList')[0],
    button: (title) => all(render(), (node) => node.type === 'TouchableOpacity' && strings(node) === title)[0],
    unmount() { cleanup(); assert.ok(removed); assert.ok(cleared); },
  };
}

const flush = () => new Promise(setImmediate);

test('RPC encaminha cancelamento e aceita janelas válidas ativa e inativa e lista vazia', async () => {
  const { service, calls } = rpcWith([{ data: inactive }, { data: morning }, { data: turn('2026-12-07', false) }]);
  const controller = new AbortController();
  assert.equal(await service(controller.signal), inactive);
  assert.equal(await service(), morning);
  assert.equal((await service()).pendentes.length, 0);
  assert.equal(calls[0].name, 'pp_alertas_fim_plantao');
  assert.equal(calls[0].signal, controller.signal);
  assert.equal(calls[1].signal, undefined);
});

test('RPC diferencia resposta vazia de erro ou contrato inválido e sanitiza mensagem', async () => {
  const { service } = rpcWith([
    { error: { message: 'erro privado de teste' } }, new Error('erro privado de teste'),
    { data: null }, { data: [] }, { data: { ...inactive, janela_id: 'incorreta' } },
    { data: { ...evening, fim_turno: 'inválido' } },
    { data: { ...evening, pendentes: [{ ...draft, tem_rascunho: 'sim' }] } },
  ]);
  for (let i = 0; i < 7; i++) {
    await assert.rejects(service(), { message: 'Não foi possível verificar as pendências do plantão.' });
  }
});

test('exibe status por paciente e horário de Brasília de manhã e à noite', async () => {
  const ui = component([morning, inactive, evening]);
  await flush();
  assert.match(strings(ui.modal()), /07:00.*1 paciente sem passagem finalizada/);
  const row = ui.lista().props.renderItem({ item: draft });
  assert.match(strings(row), /Paciente B.*Setor não informado.*Sem leito informado.*Rascunho/);
  await ui.poll();
  assert.equal(ui.modal(), undefined);
  await ui.poll();
  assert.match(strings(ui.modal()), /19:00.*2 pacientes sem passagem finalizada/);
  assert.match(strings(ui.lista().props.renderItem({ item: withoutDraft })), /Setor A.*Leito 1.*Sem registro/);
  ui.unmount();
});

test('atualiza lista enquanto aberta e não repete após Entendi no mesmo primeiro plano', async () => {
  const ui = component([evening, { ...evening, pendentes: [draft] }, evening, inactive, morning]);
  await flush();
  assert.equal(ui.lista().props.data.length, 2);
  await ui.poll();
  assert.equal(ui.lista().props.data.length, 1);
  ui.button('Entendi').props.onPress();
  assert.equal(ui.modal(), undefined);
  await ui.poll();
  assert.equal(ui.modal(), undefined);
  await ui.poll();
  assert.equal(ui.modal(), undefined);
  await ui.poll();
  assert.ok(ui.modal());
  ui.unmount();
});

test('erro permite tentativa manual sem consultas sobrepostas e limpa a faixa após recuperação', async () => {
  const retry = deferred();
  const ui = component([new Error('Falha simulada'), retry.promise]);
  await flush();
  assert.match(strings(ui.render()), /Falha simulada/);
  assert.equal(ui.modal(), undefined);
  ui.button('Tentar novamente').props.onPress();
  assert.ok(ui.button('Verificando…').props.disabled);
  await ui.poll();
  assert.equal(ui.calls.length, 2);
  retry.resolve(evening);
  await flush();
  assert.ok(ui.modal());
  assert.doesNotMatch(strings(ui.render()), /Falha simulada|Tentar novamente/);
  ui.unmount();
});

test('não consulta em segundo plano e volta a consultar imediatamente ao entrar em primeiro plano', async () => {
  const ui = component([evening], 'background');
  assert.equal(ui.calls.length, 0);
  await ui.poll();
  assert.equal(ui.calls.length, 0);
  ui.change('active');
  assert.equal(ui.calls.length, 1);
  await flush();
  assert.ok(ui.modal());
  ui.change('background');
  assert.equal(ui.modal(), undefined);
  ui.unmount();
});

test('aborta consulta ao sair e ignora resposta antiga em retorno antes da consulta terminar', async () => {
  const old = deferred();
  const ui = component([old.promise, evening]);
  assert.equal(ui.calls.length, 1);
  ui.change('background');
  assert.ok(ui.calls[0].aborted);
  ui.change('active');
  assert.equal(ui.calls.length, 1);
  old.resolve(morning);
  await flush();
  assert.equal(ui.calls.length, 2);
  assert.match(strings(ui.modal()), /19:00/);
  ui.unmount();
});

test('desmontagem cancela consulta pendente e descarta a resposta posterior', async () => {
  const pending = deferred();
  const ui = component([pending.promise]);
  ui.unmount();
  assert.ok(ui.calls[0].aborted);
  pending.resolve(evening);
  await flush();
  assert.equal(ui.modal(), undefined);
});

test('consulta reabertura e mostra novamente pendências do mesmo turno após Entendi', async () => {
  const ui = component([evening, evening]);
  await flush();
  ui.button('Entendi').props.onPress();
  assert.equal(ui.modal(), undefined);
  ui.change('background');
  assert.equal(ui.calls.length, 1);
  ui.change('active');
  await flush();
  assert.equal(ui.calls.length, 2);
  assert.equal(ui.lista().props.data, evening.pendentes);
  ui.unmount();
});

test('fecha lista no mesmo turno após finalização de todas as passagens', async () => {
  const ui = component([evening, { ...evening, pendentes: [] }]);
  await flush();
  assert.ok(ui.modal());
  await ui.poll();
  assert.equal(ui.modal(), undefined);
  assert.equal(ui.render(), null);
  ui.unmount();
});
