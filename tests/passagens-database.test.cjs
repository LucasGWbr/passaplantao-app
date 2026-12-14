const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// O banco é descartável e não utiliza .env, rede, contas ou dados do hospital.
// PGlite pode ser instalado fora do repositório; veja docs/testes-conexao.md.
let PGlite;
try {
  ({ PGlite } = require(process.env.PGLITE_MODULE_PATH || '@electric-sql/pglite'));
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

const uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const PATIENT = uuid(10);
const AUTHOR = uuid(1);
const RECEIVER = uuid(2);
const AUTH_AUTHOR = uuid(101);
const AUTH_RECEIVER = uuid(102);
const AUTH_OUTSIDER = uuid(103);
const sqlFile = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('PostgreSQL: integridade das passagens, permissões e repetição de operações', {
  skip: !PGlite && 'PGlite indisponível. Defina PGLITE_MODULE_PATH para executar os testes reais de banco.',
}, async (t) => {
  const db = new PGlite();
  await db.exec(sqlFile('tests/fixtures/passagens-schema.sql'));
  // Executa as regras reais, sem substituir RLS, RPCs ou triggers por mocks.
  for (const file of [
    '20261028_pacientes_ativo.sql',
    '20261103_leitos_checklist.sql',
    '20261106_ficha_passagem_parcial.sql',
    '20261108_finalizacao_passagem.sql',
    '20261108_fix_tipos_profissional.sql',
    '20261109_administracao_historico.sql',
    '20261130_passagens_resilientes.sql',
  ]) await db.exec(sqlFile(`database/${file}`));

  await db.exec(`
    insert into public.setores(id,nome) values ('${uuid(20)}','Setor de teste'),('${uuid(21)}','Outro setor');
    insert into public.profissionais(id,auth_id,nome,email,funcao) values
      ('${AUTHOR}','${AUTH_AUTHOR}','Autor sintético','autor@example.invalid','Enfermeiro'),
      ('${RECEIVER}','${AUTH_RECEIVER}','Recebedor sintético','recebedor@example.invalid','Enfermeiro'),
      ('${uuid(3)}','${AUTH_OUTSIDER}','Outro setor','outro@example.invalid','Enfermeiro');
    insert into public.profissional_setor(profissional_id,setor_id) values
      ('${AUTHOR}','${uuid(20)}'),('${RECEIVER}','${uuid(20)}'),('${uuid(3)}','${uuid(21)}');
    insert into public.pacientes(id,identificacao,setor_id,nivel_dependencia)
      values ('${PATIENT}','Paciente sintético','${uuid(20)}','Inicial');
  `);

  const as = async (authId) => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [authId]);
    await db.exec('set local role authenticated');
  };
  const save = async (key, data = {}, target = null) => {
    const result = await db.query(
      'select public.pp_salvar_passagem($1::text,$2::text,$3::jsonb) as passagem',
      [key, target, JSON.stringify({ paciente_id: PATIENT, estado_geral: 'Estável', ...data })],
    );
    return result.rows[0].passagem;
  };
  const confirm = async (id) => (await db.query(
    'select public.pp_confirmar_item($1::text) as confirmacao', [id],
  )).rows[0].confirmacao;
  const items = async (id) => (await db.query(
    'select * from public.itens_checklist where passagem_id=$1::uuid order by descricao', [id],
  )).rows;
  const count = async (table) => Number((await db.query(`select count(*) as total from public.${table}`)).rows[0].total);
  const metadata = async (id) => (await db.query(
    'select operacoes_salvamento from public.passagens_plantao where id=$1::uuid', [id],
  )).rows[0].operacoes_salvamento;
  const rejectsSql = async (action, expected) => {
    await db.exec('savepoint expected_error');
    try { await assert.rejects(action, expected); }
    finally { await db.exec('rollback to savepoint expected_error'); }
  };
  const isolated = (fn) => async () => {
    await db.exec('begin');
    try { await as(AUTH_AUTHOR); await fn(); }
    finally { await db.exec('rollback'); }
  };

  try {
    await t.test('instalação nova não cria tabela de operações', isolated(async () => {
      const result = await db.query("select to_regclass('public.pp_operacoes_passagem') as tabela");
      assert.equal(result.rows[0].tabela, null);
      const passage = await save('metadata-on-existing-table');
      assert.equal('operacoes_salvamento' in passage, false);
      assert.ok((await metadata(passage.id))[`${AUTH_AUTHOR}:metadata-on-existing-table`]);
    }));

    await t.test('somente parte dos críticos confirmada bloqueia RPC e INSERT direto', isolated(async () => {
      const passage = await save('critical-base', { rascunho: false, itensChecklist: [
        { descricao: 'Crítico A', prioridade: 'critico' },
        { descricao: 'Crítico B', prioridade: 'critico' },
      ] });
      const care = await items(passage.id);
      await rejectsSql(() => confirm(care[0].id), /autor/i);
      await as(AUTH_RECEIVER);
      await confirm(care[0].id);
      await as(AUTH_AUTHOR);
      await rejectsSql(() => save('blocked'), /cr.ticos pendentes/i);
      await rejectsSql(() => db.query(`insert into public.passagens_plantao
        (paciente_id,profissional_id,estado_geral,rascunho)
        values ($1::uuid,$2::uuid,'Estável',true)`, [PATIENT, AUTHOR]), /cr.ticos pendentes/i);
      await as(AUTH_RECEIVER);
      await confirm(care[1].id);
      await as(AUTH_AUTHOR);
      assert.equal((await save('allowed')).rascunho, true);
    }));

    await t.test('crítico histórico continua bloqueando quando a última passagem não tem itens', isolated(async () => {
      const old = await save('older', { rascunho: false, itensChecklist: [{ descricao: 'Antigo', prioridade: 'critico' }] });
      // Reproduz o estado legado possível quando a instalação estava sem a trava.
      await db.exec('reset role; alter table public.passagens_plantao disable trigger passagens_bloquear_criticos_pendentes');
      await as(AUTH_AUTHOR);
      await save('newer-legacy', { rascunho: false });
      await db.exec('reset role; alter table public.passagens_plantao enable trigger passagens_bloquear_criticos_pendentes');
      await as(AUTH_AUTHOR);
      assert.ok(old.id);
      await rejectsSql(() => save('new-after-legacy'), /cr.ticos pendentes/i);
    }));

    await t.test('rascunho já aberto também não pode finalizar enquanto existir outro crítico', isolated(async () => {
      const first = await save('draft-first', { itensChecklist: [{ descricao: 'Crítico', prioridade: 'critico' }] });
      const second = await save('draft-second');
      await save('finalize-first', { rascunho: false }, first.id);
      await rejectsSql(() => save('finalize-second', { rascunho: false }, second.id), /cr.ticos pendentes/i);
      await rejectsSql(() => db.query('update public.passagens_plantao set rascunho=false where id=$1::uuid', [second.id]), /cr.ticos pendentes/i);
    }));

    await t.test('rotina, críticos cancelados e passagens arquivadas não bloqueiam', isolated(async () => {
      const draft = await save('canceled-draft', { itensChecklist: [{ descricao: 'Cancelar', prioridade: 'critico' }] });
      const [care] = await items(draft.id);
      await save('cancel-and-finalize', { rascunho: false, itensChecklist: [{ ...care, cancelarAgora: true }] }, draft.id);
      await save('routine-finalized', { rascunho: false, itensChecklist: [{ descricao: 'Rotina', prioridade: 'rotina' }] });
      const critical = await save('archive-critical', { rascunho: false, itensChecklist: [{ descricao: 'Arquivar', prioridade: 'critico' }] });
      await db.exec('reset role');
      await db.query('update public.profissionais set nivel_acesso=\'admin\' where id=$1::uuid', [AUTHOR]);
      await as(AUTH_AUTHOR);
      await db.query('update public.passagens_plantao set ativo=false where id=$1::uuid', [critical.id]);
      assert.equal((await save('after-archive')).rascunho, true);
    }));

    await t.test('falha em cuidado reverte passagem, pendências e dependência do paciente', isolated(async () => {
      const before = await count('passagens_plantao');
      await rejectsSql(() => save('atomic-failure', {
        rascunho: false, nivel_dependencia: 'Alterado', pendencias: [{ descricao: 'Pendência' }],
        itensChecklist: [{ descricao: 'Válido', prioridade: 'rotina' }, { descricao: 'Inválido', prioridade: 'invalida' }],
      }), (error) => { assert.equal(error.code, 'PP001'); return true; });
      assert.equal(await count('passagens_plantao'), before);
      assert.equal(await count('itens_checklist'), 0);
      assert.equal(await count('pendencias'), 0);
      assert.equal((await db.query('select nivel_dependencia from public.pacientes where id=$1::uuid', [PATIENT])).rows[0].nivel_dependencia, 'Inicial');
    }));

    await t.test('repetir operação aceita retorna mesmo registro e não duplica filhos', isolated(async () => {
      const data = { rascunho: false, nivel_dependencia: 'Atualizado', pendencias: [{ descricao: 'Pendência' }], itensChecklist: [{ descricao: 'Cuidado', prioridade: 'rotina' }] };
      const first = await save('committed-replay', data);
      const replay = await save('committed-replay', data);
      assert.deepEqual(replay, first);
      assert.equal(await count('passagens_plantao'), 1);
      assert.equal(await count('itens_checklist'), 1);
      assert.equal(await count('pendencias'), 1);
      assert.equal((await db.query('select nivel_dependencia from public.pacientes where id=$1::uuid', [PATIENT])).rows[0].nivel_dependencia, 'Atualizado');
      await rejectsSql(() => save('committed-replay', { ...data, observacao: 'Alterada' }), /outros dados/i);
      assert.equal('operacoes_salvamento' in replay, false);
      assert.equal(Object.keys(await metadata(first.id)).length, 1);
    }));

    await t.test('repetir edição finalizada não tenta editar novamente nem insere cuidado duplicado', isolated(async () => {
      const draft = await save('edit-draft');
      const data = { rascunho: false, itensChecklist: [{ descricao: 'Novo no update', prioridade: 'rotina' }] };
      const first = await save('edit-finalize', data, draft.id);
      assert.deepEqual(await save('edit-finalize', data, draft.id), first);
      assert.equal(await count('itens_checklist'), 1);
      await rejectsSql(() => save('another-edit', data, draft.id), /finalizada/i);
    }));

    await t.test('recibos anteriores sobrevivem a edições e replays retornam o estado atual', isolated(async () => {
      const creation = { observacao: 'Versão inicial', itensChecklist: [{ descricao: 'Preservar cuidado', prioridade: 'rotina' }] };
      const draft = await save('old-create', creation);
      const originalReceipt = (await metadata(draft.id))[`${AUTH_AUTHOR}:old-create`];
      const editing = { observacao: 'Versão intermediária', nivel_dependencia: 'Intermediário' };
      const updated = await save('old-update', editing, draft.id);
      const updateReceipt = (await metadata(draft.id))[`${AUTH_AUTHOR}:old-update`];
      assert.equal(updated.observacao, editing.observacao);
      const finalized = await save('latest-finalize', { observacao: 'Versão final', rascunho: false, nivel_dependencia: 'Final' }, draft.id);
      assert.deepEqual(await save('old-create', creation), finalized);
      assert.deepEqual(await save('old-update', editing, draft.id), finalized);
      assert.equal(await count('passagens_plantao'), 1);
      assert.equal(await count('itens_checklist'), 1);
      assert.equal((await db.query('select nivel_dependencia from public.pacientes where id=$1::uuid', [PATIENT])).rows[0].nivel_dependencia, 'Final');
      const receipts = await metadata(draft.id);
      assert.equal(Object.keys(receipts).length, 3);
      assert.deepEqual(receipts[`${AUTH_AUTHOR}:old-create`], originalReceipt);
      assert.deepEqual(receipts[`${AUTH_AUTHOR}:old-update`], updateReceipt);
      assert.equal('operacoes_salvamento' in finalized, false);
      await rejectsSql(() => save('old-create', { ...creation, observacao: 'Fraude' }), /outros dados/i);
      await rejectsSql(() => save('old-update', { ...editing, observacao: 'Fraude' }, draft.id), /outros dados/i);
    }));

    await t.test('replay de passagem arquivada retorna o mesmo registro atual sem reativar', isolated(async () => {
      const data = { observacao: 'Finalizada antes do arquivamento', rascunho: false };
      const finalized = await save('replay-after-archive', data);
      await db.exec('reset role');
      await db.query('update public.profissionais set nivel_acesso=\'admin\' where id=$1::uuid', [AUTHOR]);
      await as(AUTH_AUTHOR);
      await db.query('update public.passagens_plantao set ativo=false where id=$1::uuid', [finalized.id]);
      const replay = await save('replay-after-archive', data);
      assert.equal(replay.id, finalized.id);
      assert.equal(replay.ativo, false);
      assert.equal(replay.observacao, data.observacao);
      assert.equal(await count('passagens_plantao'), 1);
    }));

    await t.test('mesma chave em duas contas não reutiliza operação de outro profissional', isolated(async () => {
      const data = { observacao: 'Mesmos dados em contas distintas', rascunho: true };
      const authorResult = await save('same-key', data);
      await as(AUTH_RECEIVER);
      const receiverResult = await save('same-key', data);
      assert.notEqual(receiverResult.id, authorResult.id);
      assert.equal(receiverResult.profissional_id, RECEIVER);
      assert.equal((await save('same-key', data)).id, receiverResult.id);
      await as(AUTH_AUTHOR);
      assert.equal((await save('same-key', data)).id, authorResult.id);
      const authorMetadata = await metadata(authorResult.id);
      const receiverMetadata = await metadata(receiverResult.id);
      assert.ok(authorMetadata[`${AUTH_AUTHOR}:same-key`]);
      assert.equal(authorMetadata[`${AUTH_RECEIVER}:same-key`], undefined);
      assert.ok(receiverMetadata[`${AUTH_RECEIVER}:same-key`]);
      assert.equal(await count('passagens_plantao'), 2);
    }));

    await t.test('metadados não podem ser falsificados nem apagados por escrita direta, inclusive admin', isolated(async () => {
      const spoof = { [`${AUTH_AUTHOR}:forged`]: { hash: 'forged', profissional_id: AUTHOR } };
      await rejectsSql(() => db.query(`insert into public.passagens_plantao
        (paciente_id,profissional_id,estado_geral,rascunho,operacoes_salvamento)
        values ($1::uuid,$2::uuid,'Estável',true,$3::jsonb)`, [PATIENT, AUTHOR, JSON.stringify(spoof)]));
      const draft = await save('protected-metadata');
      const initial = await metadata(draft.id);
      await rejectsSql(() => db.query('update public.passagens_plantao set operacoes_salvamento=$2::jsonb where id=$1::uuid', [draft.id, JSON.stringify(spoof)]));
      await rejectsSql(() => db.query("update public.passagens_plantao set operacoes_salvamento='{}'::jsonb where id=$1::uuid", [draft.id]));
      await db.exec('reset role');
      await db.query('update public.profissionais set nivel_acesso=\'admin\' where id=$1::uuid', [AUTHOR]);
      await as(AUTH_AUTHOR);
      await rejectsSql(() => db.query('update public.passagens_plantao set operacoes_salvamento=$2::jsonb where id=$1::uuid', [draft.id, JSON.stringify(spoof)]));
      await rejectsSql(() => db.query(`insert into public.passagens_plantao
        (paciente_id,profissional_id,estado_geral,rascunho,operacoes_salvamento)
        values ($1::uuid,$2::uuid,'Estável',true,$3::jsonb)`, [PATIENT, AUTHOR, JSON.stringify(spoof)]));
      assert.deepEqual(await metadata(draft.id), initial);
      const reserved = await save('ignore-reserved-input', { operacoes_salvamento: spoof });
      const actual = await metadata(reserved.id);
      assert.equal(Object.keys(actual).length, 1);
      assert.ok(actual[`${AUTH_AUTHOR}:ignore-reserved-input`]);
      assert.equal(actual[`${AUTH_AUTHOR}:forged`], undefined);
      assert.equal('operacoes_salvamento' in reserved, false);
    }));

    await t.test('confirmação repetida preserva autoria, data e quantidade', isolated(async () => {
      const passage = await save('confirmation-base', { rascunho: false, itensChecklist: [{ descricao: 'Receber', prioridade: 'rotina' }] });
      const [care] = await items(passage.id);
      await as(AUTH_RECEIVER);
      const first = await confirm(care.id);
      const replay = await confirm(care.id);
      assert.deepEqual(replay, first);
      assert.equal(first.confirmado_por, RECEIVER);
      assert.equal(await count('confirmacoes_checklist'), 1);
      await rejectsSql(() => db.query('delete from public.confirmacoes_checklist where item_id=$1::uuid', [care.id]));
    }));

    await t.test('INSERT REST direto também rejeita item próprio, cancelado ou em rascunho', isolated(async () => {
      const draft = await save('direct-confirm-draft', { itensChecklist: [{ descricao: 'Cancelável', prioridade: 'rotina' }] });
      const [cancelable] = await items(draft.id);
      const directConfirm = (id) => db.query('insert into public.confirmacoes_checklist(item_id) values ($1::uuid)', [id]);
      await as(AUTH_RECEIVER);
      await rejectsSql(() => directConfirm(cancelable.id));
      await as(AUTH_AUTHOR);
      await save('direct-confirm-cancel', {
        rascunho: false, itensChecklist: [{ ...cancelable, cancelarAgora: true }],
      }, draft.id);
      const finished = await save('direct-confirm-active', {
        rascunho: false, itensChecklist: [{ descricao: 'Receber', prioridade: 'rotina' }],
      });
      const [active] = await items(finished.id);
      await rejectsSql(() => directConfirm(active.id));
      await as(AUTH_RECEIVER);
      await rejectsSql(() => directConfirm(cancelable.id));
      await directConfirm(active.id);
      const recovered = await confirm(active.id);
      assert.equal(recovered.confirmado_por, RECEIVER);
      assert.equal(await count('confirmacoes_checklist'), 1);
    }));

    await t.test('perfil sem setor e acesso anônimo não podem salvar nem confirmar', isolated(async () => {
      const passage = await save('permissions-base', { rascunho: false, itensChecklist: [{ descricao: 'Privado', prioridade: 'rotina' }] });
      const [care] = await items(passage.id);
      await as(AUTH_OUTSIDER);
      await rejectsSql(() => save('forbidden'), /acesso ao setor/i);
      await rejectsSql(() => confirm(care.id), /acesso ao setor/i);
      await db.exec('reset role; set local role anon');
      await rejectsSql(() => save('anonymous'), /permission denied/i);
      await rejectsSql(() => confirm(care.id), /permission denied/i);
    }));

    await t.test('reaplicação importa recibo legado opcional preservando tabela e estado clínico atual', isolated(async () => {
      const legacyData = { observacao: 'Estado no recibo legado', rascunho: true };
      const first = await save('existing-current-row', legacyData);
      const latest = await save('later-state', { observacao: 'Estado atual preservado', rascunho: false }, first.id);
      await db.exec('reset role');
      // Apenas o cenário de compatibilidade possui a tabela da versão anterior.
      await db.exec(`create table public.pp_operacoes_passagem (
        auth_id uuid not null, operacao_id text not null, profissional_id text not null,
        paciente_id text not null, requisicao jsonb not null, resultado jsonb not null,
        criado_em timestamptz not null default now(), primary key(auth_id, operacao_id)
      )`);
      await db.query(`insert into public.pp_operacoes_passagem
        (auth_id,operacao_id,profissional_id,paciente_id,requisicao,resultado)
        values ($1::uuid,'legacy-key',$2,$3,$4::jsonb,$5::jsonb)`, [
        AUTH_AUTHOR, AUTHOR, PATIENT,
        JSON.stringify({ passagem_id: null, dados: { paciente_id: PATIENT, estado_geral: 'Estável', ...legacyData } }),
        JSON.stringify(first),
      ]);
      // Mantém o isolamento do teste: o arquivo real roda na transação externa.
      const migration = sqlFile('database/20261130_passagens_resilientes.sql')
        .replace(/^begin;\r?$/m, '').replace(/^commit;\r?$/m, '');
      await db.exec(migration);
      await as(AUTH_AUTHOR);
      const replay = await save('legacy-key', legacyData);
      assert.deepEqual(replay, latest);
      assert.equal(await count('passagens_plantao'), 1);
      const receipts = await metadata(first.id);
      assert.equal(Object.keys(receipts).length, 3);
      assert.ok(receipts[`${AUTH_AUTHOR}:existing-current-row`]);
      assert.ok(receipts[`${AUTH_AUTHOR}:later-state`]);
      assert.ok(receipts[`${AUTH_AUTHOR}:legacy-key`]);
      await db.exec('reset role');
      assert.equal(await count('pp_operacoes_passagem'), 1);
    }));
  } finally {
    await db.close();
  }
});
