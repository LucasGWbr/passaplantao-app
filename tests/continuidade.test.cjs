const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const { selecionarContinuidade, criticosAnteriores, idadePaciente } = vm.runInNewContext(
  fs.readFileSync('src/utils/continuidade.js', 'utf8').replace(/export /g, '') +
    '\n({ selecionarContinuidade, criticosAnteriores, idadePaciente });',
);
const registros = [
  { id: 'alheio', rascunho: true, profissional_id: 'outro', perfil_formulario: 'enfermeiro' },
  { id: 'incompativel', rascunho: true, profissional_id: 'eu', perfil_formulario: 'tecnico' },
  { id: 'meu', rascunho: true, profissional_id: 'eu', perfil_formulario: 'enfermeiro' },
  { id: 'final', rascunho: false, profissional_id: 'eu', perfil_formulario: 'enfermeiro' },
  { id: 'anterior', rascunho: false, profissional_id: 'outro', perfil_formulario: 'tecnico' },
];
test('anterior nunca é rascunho; registro em curso respeita autor e função; histórico não duplica', () => {
  const { anterior, atual, historico } = selecionarContinuidade(registros, 'eu', 'enfermeiro');
  assert.equal(anterior.id, 'final');
  assert.equal(atual.id, 'meu');
  assert.deepEqual(
    Array.from(historico, (p) => p.id),
    ['alheio', 'incompativel', 'anterior'],
  );
  assert.equal(selecionarContinuidade(registros, null, 'enfermeiro').atual, null);
  assert.equal(selecionarContinuidade(registros, 'eu', null).atual, null);
});
test('finalizada só é atual se seu ID é conhecido nesta sessão e pertence ao profissional; nunca se torna editável', () => {
  const fluxo = selecionarContinuidade(registros, 'eu', 'enfermeiro', 'final');
  assert.equal(fluxo.atual.rascunho, false);
  assert.equal(fluxo.anterior.id, 'anterior');
  assert.ok(!fluxo.historico.some((p) => p.id === 'final' || p.id === 'anterior'));
  assert.equal(selecionarContinuidade(registros, 'eu', 'enfermeiro', 'alheio').atual.id, 'meu');
  assert.equal(
    selecionarContinuidade(
      registros.filter((p) => !p.rascunho),
      'eu',
      'enfermeiro',
    ).atual,
    null,
  );
});
test('críticos antigos continuam pendentes após confirmação parcial; rascunhos, cancelados e arquivados não bloqueiam', () => {
  const dados = [...registros, { id: 'arquivado', ativo: false, rascunho: false }];
  const cuidados = [
    { id: 'a', passagem_id: 'final', prioridade: 'critico' },
    { id: 'b', passagem_id: 'anterior', prioridade: 'critico' },
    { id: 'c', passagem_id: 'meu', prioridade: 'critico' },
    { id: 'd', passagem_id: 'arquivado', prioridade: 'critico' },
    { id: 'e', passagem_id: 'final', prioridade: 'rotina' },
    { id: 'f', passagem_id: 'anterior', prioridade: 'critico', cancelado_em: 'ontem' },
  ];
  assert.equal(criticosAnteriores(cuidados, dados).length, 2);
  cuidados[0].confirmado = true;
  assert.equal(criticosAnteriores(cuidados, dados).length, 1);
  cuidados[1].confirmado = true;
  assert.equal(criticosAnteriores(cuidados, dados).length, 0);
});
test('idade considera aniversário e valores inválidos', () => {
  assert.equal(idadePaciente('1958-12-12', new Date('2026-12-11T12:00:00')), 67);
  assert.equal(idadePaciente('1958-12-11', new Date('2026-12-11T12:00:00')), 68);
  assert.equal(idadePaciente('inválida'), null);
});
