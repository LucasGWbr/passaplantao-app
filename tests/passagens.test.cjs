const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadServices } = require('./helpers/service.cjs');

function client({ finalized = false, failChecklist = false, pacienteAtivo = true } = {}) {
  const calls = [];
  const memory = storage ?? {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value); },
    removeItem: async (key) => { values.delete(key); },
  };
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'auth' } } } }) },
    rpc: async (nome) => {
      assert.equal(nome, 'pp_perfil_formulario_atual');
      return { data: 'enfermeiro' };
    },
    from(table) {
      let action = 'select', payload, filters = [];
      const query = {
        select() { return query; },
        eq(key, value) { filters.push([key, value]); return query; },
        insert(value) { action = 'insert'; payload = value; return query; },
        update(value) { action = 'update'; payload = value; return query; },
        delete() { action = 'delete'; return query; },
        order() { return query; },
        single() { return query; },
        then(resolve, reject) {
          calls.push({ table, action, payload, filters });
          let data;
          if (table === 'profissionais') data = { id: 'author', ativo: true };
          if (table === 'pacientes') data = { ativo: pacienteAtivo };
          if (table === 'itens_checklist') {
            if (failChecklist && action === 'insert') return Promise.resolve({ error: { message: 'Falha no cuidado' } }).then(resolve, reject);
            data = action === 'select' ? [] : { id: 'care' };
          }
          if (table === 'passagens_plantao') {
            if (action === 'insert') { draft = payload.rascunho; data = { id: 'handover', ...payload }; }
            if (action === 'select') data = { rascunho: draft, pacientes: { ativo: true } };
            if (action === 'update') {
              if (filters.some(([k,v]) => k === 'rascunho' && v !== draft)) data = [];
              else { draft = payload.rascunho ?? draft; data = payload.rascunho === false ? { id: 'handover', rascunho: false } : [{ id: 'handover', rascunho: draft }]; }
            }
            if (action === 'delete') data = draft ? [{ id: 'handover' }] : [];
          }
          return Promise.resolve({ data }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  const services = loadServices(supabase, memory);
  return { ...services.api(), load: services.load, calls, storage: memory, values };
}
const payload = () => ({ paciente_id: 'patient', estado_geral: 'Estável', rascunho: false, nivel_dependencia: 'Cuidados Mínimos', itensChecklist: [{ descricao: 'Conferir acesso', prioridade: 'critico' }] });

test('creates/updates patient, handover and care using one server transaction only', async () => {
  const c = client();
  await c.passagensApi.create(payload());
  await c.passagensApi.update('draft', payload());
  assert.equal(c.calls.length, 2);
  assert.equal(c.calls[0].name, 'pp_salvar_passagem');
  assert.equal(c.calls[0].args.p_passagem_id, null);
  assert.equal(c.calls[1].args.p_passagem_id, 'draft');
  assert.equal(c.calls[0].args.p_dados.nivel_dependencia, 'Cuidados Mínimos');
  assert.equal(c.values.size, 0);
});

test('preserves the exact operation after commit response is lost, even across app restart', async () => {
  let accepted;
  const c = client({ rpc: async (_name, args) => { accepted = JSON.parse(JSON.stringify(args)); throw new TypeError('Network request failed'); } });
  const dados = payload();
  await assert.rejects(c.passagensApi.create(dados), /internet/);
  dados.itensChecklist[0].descricao = 'Alterada depois';
  const stored = await c.passagensApi.salvamentoPendente('patient');
  assert.equal(stored.dados.itensChecklist[0].descricao, 'Conferir acesso');
  const restarted = client({ storage: c.storage, rpc: async (_name, args) => {
    assert.deepEqual(JSON.parse(JSON.stringify(args)), accepted);
    return { data: { id: 'committed-once' } };
  } });
  const result = await restarted.passagensApi.repetirSalvamento('patient');
  assert.equal(result.id, 'committed-once');
  assert.equal(await restarted.passagensApi.salvamentoPendente('patient'), null);
});

test('does not accept a new payload while the previous operation has an uncertain outcome', async () => {
  const c = client({ rpc: async () => ({ error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }) });
  await assert.rejects(c.passagensApi.create(payload()), /internet/);
  await assert.rejects(c.passagensApi.create({ ...payload(), observacao: 'Outra' }), /aguardando confirmação/);
  assert.equal(c.calls.length, 1);
  assert.ok(await c.passagensApi.salvamentoPendente('patient'));
});

test('a definitive server rejection clears pending data and never reports success', async () => {
  const c = client({ rpc: async () => ({ error: { message: 'Confirme todos os críticos', code: 'P0001' }, status: 400 }) });
  await assert.rejects(c.passagensApi.create(payload()), /Confirme todos/);
  assert.equal(await c.passagensApi.salvamentoPendente('patient'), null);
});

test('a retry rejected before receipt lookup preserves the key of an earlier commit', async () => {
  let attempt = 0;
  const c = client({ rpc: async () => {
    attempt += 1;
    if (attempt === 1) throw new Error('Failed to fetch');
    if (attempt === 2) return { error: { message: 'JWT expired', code: 'PGRST301' }, status: 401 };
    if (attempt === 3) return { error: { message: 'Perfil desativado', code: 'P0001' }, status: 400 };
    return { data: { id: 'original-commit' } };
  } });
  await assert.rejects(c.passagensApi.create(payload()), /internet/);
  const original = await c.passagensApi.salvamentoPendente('patient');
  await assert.rejects(c.passagensApi.repetirSalvamento('patient'), /JWT/);
  await assert.rejects(c.passagensApi.repetirSalvamento('patient'), /Perfil/);
  assert.equal((await c.passagensApi.salvamentoPendente('patient')).operacaoId, original.operacaoId);
  assert.equal((await c.passagensApi.repetirSalvamento('patient')).id, 'original-commit');
  assert.equal(new Set(c.calls.map(call => call.args.p_operacao_id)).size, 1);
});

test('a replay proven rolled back by the server allows correcting the form', async () => {
  let attempt = 0;
  const c = client({ rpc: async () => ++attempt === 1
    ? { error: { message: 'Failed to fetch' }, status: 0 }
    : { error: { message: 'Confirme os críticos', code: 'PP001' }, status: 400 } });
  await assert.rejects(c.passagensApi.create(payload()));
  await assert.rejects(c.passagensApi.repetirSalvamento('patient'), /Confirme/);
  assert.equal(await c.passagensApi.salvamentoPendente('patient'), null);
});

test('empty server response remains uncertain and cannot be treated as accepted', async () => {
  const c = client({ rpc: async () => ({ data: null }) });
  await assert.rejects(c.passagensApi.create(payload()), /não confirmou/);
  assert.ok(await c.passagensApi.salvamentoPendente('patient'));
});

test('storage failure before dispatch does not send any write', async () => {
  const c = client({ storage: { getItem: async () => null, setItem: async () => { throw new Error('Storage unavailable'); } } });
  await assert.rejects(c.passagensApi.create(payload()), /Storage unavailable/);
  assert.equal(c.calls.length, 0);
});

test('failure clearing a committed request preserves the key for safe replay', async () => {
  let failCleanup = true;
  const data = new Map();
  const storage = { getItem: async k => data.get(k), setItem: async (k,v) => data.set(k,v), removeItem: async k => { if (failCleanup) throw new Error('Cleanup failed'); data.delete(k); } };
  const c = client({ storage });
  await assert.rejects(c.passagensApi.create(payload()), /Cleanup failed/);
  failCleanup = false;
  await c.passagensApi.repetirSalvamento('patient');
  assert.equal(c.calls[0].args.p_operacao_id, c.calls[1].args.p_operacao_id);
});

test('simultaneous taps share one pending request and wait for server acceptance', async () => {
  let finish;
  const c = client({ rpc: async () => new Promise(resolve => { finish = resolve; }) });
  let completed = false;
  const first = c.passagensApi.create(payload()).then(result => { completed = true; return result; });
  const second = c.passagensApi.create(payload());
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.calls.length, 1);
  assert.equal(completed, false);
  finish({ data: { id: 'accepted' } });
  assert.equal((await first).id, 'accepted');
  assert.equal((await second).id, 'accepted');
});

test('pending requests are isolated by authenticated account', async () => {
  const c = client({ rpc: async () => { throw new Error('Failed to fetch'); } });
  await assert.rejects(c.passagensApi.create(payload()));
  const otherUser = client({ authId: 'other', storage: c.storage });
  assert.equal(await otherUser.passagensApi.salvamentoPendente('patient'), null);
  await assert.rejects(client({ authId: null }).passagensApi.create(payload()), /Entre novamente/);
});

test('retry without a pending operation fails, with no server call', async () => {
  const c = client();
  await assert.rejects(c.passagensApi.repetirSalvamento('patient'), /Não existe/);
  assert.equal(c.calls.length, 0);
});

test('confirmation awaits idempotent RPC acceptance, rejecting network/empty responses', async () => {
  const c = client({ rpc: async (name, args) => {
    assert.equal(name, 'pp_confirmar_item'); assert.equal(args.p_item_id, 'item');
    return { data: { item_id: 'item', confirmado_por: 'receiver' } };
  } });
  assert.equal((await c.checklistApi.confirm('item')).item_id, 'item');
  await assert.rejects(client({ rpc: async () => ({ error: { message: 'Network request failed' } }) }).checklistApi.confirm('item'), /internet/);
  await assert.rejects(client({ rpc: async () => ({ data: null }) }).checklistApi.confirm('item'), /não confirmou/);
});

test('archives a draft without deleting its data, rejecting an immutable handover', async () => {
  const calls = [];
  let draft = true;
  const query = {
    update(value) { calls.push(value); return query; }, eq() { return query; },
    select: async () => ({ data: draft ? [{ id: 'draft', ativo: false }] : [] }),
  };
  const c = client({ from: table => { assert.equal(table, 'passagens_plantao'); return query; } });
  await c.passagensApi.remove('draft');
  assert.equal(calls[0].ativo, false);
  draft = false;
  await assert.rejects(c.passagensApi.remove('finalized'));
});

test('never adds care to a finalized handover or edits a finalized row after rejection', async () => {
  let inserts = 0;
  const query = {
    select() { return query; }, eq() { return query; },
    single: async () => ({ data: { rascunho: false, pacientes: { ativo: true } } }),
    insert() { inserts += 1; return query; },
  };
  const c = client({ from: () => query, rpc: async () => ({ error: { code: 'PP001', message: 'Passagem finalizada: somente consulta.' } }) });
  await assert.rejects(c.checklistApi.create({ passagem_id: 'finalized', descricao: 'Novo cuidado' }), /finalizada/);
  assert.equal(inserts, 0);
  await assert.rejects(c.passagensApi.update('finalized', payload()), /finalizada/);
});

test('critical precheck includes old finalized handovers and partial confirmations', async () => {
  const filters = [];
  let confirmedAll = false;
  const c = client({ from(table) {
    const q = { select() { return q; }, eq(k,v) { filters.push([k,v]); return q; },
      is(k,v) { filters.push([k,v]); return q; }, in(k,v) { filters.push([k,v]); return q; },
      then(resolve,reject) { return Promise.resolve({ data: table === 'passagens_plantao'
        ? [{ id: 'older' }, { id: 'newer' }]
        : [{ id: 'first', confirmacoes_checklist: [{ item_id: 'first' }] }, { id: 'second', confirmacoes_checklist: confirmedAll ? [{ item_id: 'second' }] : [] }] }).then(resolve,reject); } };
    return q;
  } });
  assert.equal(await c.checklistApi.hasCriticalPending('patient'), true);
  assert.ok(filters.some(([k,v]) => k === 'rascunho' && v === false));
  assert.ok(filters.some(([k,v]) => k === 'passagem_id' && v.join(',') === 'older,newer'));
  confirmedAll = true;
  assert.equal(await c.checklistApi.hasCriticalPending('patient'), false);
});

test('query failure is propagated instead of returning an empty patient list', async () => {
  const query = { select() { return query; }, eq() { return query; }, order() { return query; }, limit: async () => ({ error: { message: 'TypeError: Load failed' } }) };
  await assert.rejects(client({ from: () => query }).pacientesApi.listBySetor('sector'), /internet/);
});

test('aborted transport is bounded and releases abort listeners/timers', async () => {
  let timeoutCallback, cleaned = false;
  const c = client();
  const loader = loadServices({}, {}, {
    setTimeout(callback) { timeoutCallback = callback; return 'timer'; },
    clearTimeout(id) { assert.equal(id, 'timer'); cleaned = true; },
    fetch: (_input, options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))),
  });
  const { fetchComTimeout } = loader.load('src/lib/requisicao.js');
  const request = fetchComTimeout('https://test');
  timeoutCallback();
  await assert.rejects(request, /aborted/);
  assert.equal(cleaned, true);
});

// Regressão da proteção do serviço: não gravar sequer o rascunho após alta.
test('rejeita nova passagem após alta antes de qualquer gravação, com e sem finalização', async () => {
  for (const rascunho of [true, false]) {
    const { passagensApi, calls } = client({ pacienteAtivo: false });
    await assert.rejects(passagensApi.create({ paciente_id: 'patient', observacao: 'Registro sintético', rascunho }), /recebeu alta/);
    assert.ok(!calls.some((c) => c.action === 'insert' || c.action === 'update'));
  }
});
