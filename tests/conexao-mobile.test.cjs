const { test } = require('node:test');
const assert = require('node:assert/strict');
const { screen, deferred } = require('./helpers/screen.cjs');
const { loadServices } = require('./helpers/service.cjs');
const { mensagemErro } = loadServices({}, {}).load('src/utils/erros.js');

const patient = { id: 'patient', identificacao: 'Paciente de teste', ativo: true };
const passage = { id: 'passage', paciente_id: patient.id, profissional_id: 'author', rascunho: false, estado_geral: 'Estável', data_hora: '2026-11-30T12:00:00Z' };
const care = { id: 'care', passagem_id: passage.id, registrado_por: 'author', descricao: 'Conferir acesso', prioridade: 'critico', confirmado: false };
function setup(overrides = {}, params = { paciente: patient }) {
  const navigation = { visits: [], backs: 0, navigate(...args) { this.visits.push(args); }, goBack() { this.backs++; } };
  const api = {
    ESTADOS_GERAIS: ['Estável', 'Atenção', 'Crítico'], STATUS_PENDENCIA: { CONCLUIDA: 'concluida' }, mensagemErro,
    getMeuProfissionalId: async () => 'receiver',
    passagensApi: { listByPaciente: async () => [passage], salvamentoPendente: async () => null, ...overrides.passagensApi },
    checklistApi: { listByPaciente: async () => [care], listByPassagem: async () => [], hasCriticalPending: async () => false, ...overrides.checklistApi },
    pacientesApi: { listBySetor: async () => [], ...overrides.pacientesApi },
  };
  const open = (name) => screen(`src/screens/${name}.js`, { route: { params }, navigation }, api);
  return { api, navigation, open };
}

test('pending committed save remains reachable before checking its own critical items', async () => {
  let criticalChecks = 0;
  const c = setup({
    passagensApi: { salvamentoPendente: async () => ({ operacaoId: 'pending-original', dados: { rascunho: false } }) },
    checklistApi: { hasCriticalPending: async () => { criticalChecks++; return true; } },
  });
  const view = c.open('PacienteDetalhesScreen');
  await view.flush();
  await view.button('+ Nova passagem').props.onPress();
  await view.flush();
  assert.equal(c.navigation.visits.length, 1);
  assert.equal(c.navigation.visits[0][0], 'NovaPassagem');
  assert.equal(c.navigation.visits[0][1].paciente.id, patient.id);
  assert.equal(criticalChecks, 0);
  view.unmount();
});

test('without a pending save the server critical precheck blocks starting a new passage', async () => {
  const c = setup({ checklistApi: { hasCriticalPending: async () => true } });
  const view = c.open('PacienteDetalhesScreen');
  await view.flush();
  await view.button('+ Nova passagem').props.onPress();
  assert.equal(c.navigation.visits.length, 0);
  assert.equal(view.alerts.length, 1);
  view.unmount();
});

test('confirmation waits for server state, suppresses double taps and reconciles lost response', async () => {
  const request = deferred();
  let confirmed = false, writes = 0;
  const c = setup({ checklistApi: {
    confirm: () => { writes++; return request.promise; },
    listByPaciente: async () => [{ ...care, confirmado: confirmed, confirmacoes: confirmed ? [{ confirmado_em: '2026-11-30T13:00:00Z' }] : [] }],
  } });
  const view = c.open('PacienteDetalhesScreen');
  await view.flush();
  const action = view.button('Confirmar recebimento').props.onPress;
  const first = action();
  await action();
  await view.flush();
  assert.equal(writes, 1);
  assert.equal(view.button('Confirmando...').props.disabled, true);
  assert.doesNotMatch(view.text(), /✓\s+Recebido/);
  confirmed = true; // O banco aceitou, mas a resposta se perdeu.
  request.reject(new TypeError('Network request failed'));
  await first;
  await view.flush();
  assert.match(view.text(), /✓\s+Recebido/);
  assert.equal(view.alerts.length, 0);
  assert.equal(writes, 1);
  view.unmount();
});

test('failed reconciliation keeps confirmation unverified until foreground refresh succeeds', async () => {
  let offline = false, confirmed = false;
  const c = setup({ checklistApi: {
    confirm: async () => { offline = true; confirmed = true; throw new Error('Failed to fetch'); },
    listByPaciente: async () => {
      if (offline) throw new Error('Network request failed');
      return [{ ...care, confirmado: confirmed }];
    },
  } });
  const view = c.open('PacienteDetalhesScreen');
  await view.flush();
  await view.button('Confirmar recebimento').props.onPress();
  await view.flush();
  assert.match(view.text(), /internet/);
  assert.doesNotMatch(view.text(), /✓\s+Recebido/);
  assert.equal(view.button('Confirmar recebimento').props.disabled, true);
  assert.equal(view.button('+ Nova passagem').props.disabled, true);
  assert.equal(view.alerts.length, 1);
  offline = false;
  view.active();
  await view.flush();
  assert.match(view.text(), /✓\s+Recebido/);
  assert.doesNotMatch(view.text(), /internet/);
  view.unmount();
});

test('failed details query shows retry instead of claiming there are no passages', async () => {
  let offline = true;
  const c = setup({ passagensApi: { listByPaciente: async () => {
    if (offline) throw new Error('Network request failed');
    return [passage];
  } } });
  const view = c.open('PacienteDetalhesScreen');
  await view.flush();
  assert.match(view.text(), /internet/);
  assert.doesNotMatch(view.text(), /Nenhuma passagem finalizada/);
  assert.equal(view.button('+ Nova passagem').props.disabled, true);
  offline = false;
  await view.button('Tentar novamente').props.onPress();
  await view.flush();
  assert.match(view.text(), /Conferir acesso/);
  assert.doesNotMatch(view.text(), /internet/);
  assert.equal(view.button('+ Nova passagem').props.disabled, false);
  view.unmount();
});

test('patient query failure displays retry and successful retry renders actual patients', async () => {
  let offline = true;
  const c = setup({ pacientesApi: { listBySetor: async () => {
    if (offline) throw new Error('Failed to fetch');
    return [patient];
  } } }, { setor: { id: 'sector' } });
  const view = c.open('PacientesScreen');
  await view.flush();
  assert.match(view.text(), /internet/);
  assert.doesNotMatch(view.text(), /Nenhum paciente/);
  offline = false;
  await view.button('Tentar novamente').props.onPress();
  await view.flush();
  assert.match(view.text(), /Paciente de teste/);
  assert.doesNotMatch(view.text(), /internet/);
  view.unmount();
});

test('pending form repeats original save and navigates only after server acceptance', async () => {
  const request = deferred();
  let replays = 0;
  const c = setup({ passagensApi: {
    salvamentoPendente: async () => ({ operacaoId: 'original', passagemId: null, dados: { estado_geral: 'Crítico', rascunho: false } }),
    repetirSalvamento: () => { replays++; return request.promise; },
  } });
  const view = c.open('NovaPassagemScreen');
  await view.flush();
  assert.match(view.text(), /Verificar salvamento/);
  assert.equal(view.nodes().filter((node) => node.type === 'TextInput').length, 0);
  const action = view.button('Tentar novamente').props.onPress;
  const first = action();
  await action();
  await view.flush();
  assert.equal(c.navigation.backs, 0);
  assert.equal(replays, 1);
  request.resolve({ id: 'original-accepted' });
  await first;
  await view.flush();
  assert.equal(c.navigation.backs, 1);
  view.unmount();
});

test('failed initial checklist load blocks the form until explicit retry succeeds', async () => {
  let offline = true;
  const c = setup({ checklistApi: { listByPassagem: async () => {
    if (offline) throw new Error('Network request failed');
    return [care];
  } } }, { paciente: patient, passagem: { ...passage, rascunho: true } });
  const view = c.open('NovaPassagemScreen');
  await view.flush();
  assert.match(view.text(), /internet/);
  assert.equal(view.nodes().filter((node) => node.type === 'TextInput').length, 0);
  offline = false;
  await view.button('Tentar novamente').props.onPress();
  await view.flush();
  assert.ok(view.nodes().some((node) => node.type === 'TextInput'));
  assert.match(view.text(), /Conferir acesso/);
  view.unmount();
});

test('network save failure keeps screen mounted and exposes a safe replay without reporting success', async () => {
  let pending = null, writes = 0;
  const c = setup({ passagensApi: {
    salvamentoPendente: async () => pending,
    create: async (dados) => { writes++; pending = { operacaoId: 'lost-response', dados }; throw new Error('Network request failed'); },
    repetirSalvamento: async () => { pending = null; return { id: 'saved-once' }; },
  } });
  const view = c.open('NovaPassagemScreen');
  await view.flush();
  const action = view.button('Salvar rascunho e continuar depois').props.onPress;
  const first = action();
  await action();
  await first;
  await view.flush();
  assert.equal(writes, 1);
  assert.equal(c.navigation.backs, 0);
  assert.equal(view.alerts.length, 1);
  assert.match(view.text(), /Verificar salvamento/);
  await view.button('Tentar novamente').props.onPress();
  await view.flush();
  assert.equal(c.navigation.backs, 1);
  assert.equal(writes, 1);
  view.unmount();
});
