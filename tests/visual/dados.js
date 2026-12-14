// Dados exclusivamente sintéticos. Este módulo só é resolvido pelo build de QA.
export const profissional = { id: 'camila', nome: 'Camila Martins', funcao: 'Enfermeira', ativo: true };
export const setor = { id: 'clinica', nome: 'Clínica médica' };
export const paciente = {
  id: 'helena',
  identificacao: 'Helena Martins',
  data_nascimento: '1958-01-01',
  leito: '12A',
  setor_id: setor.id,
  codigo_internacao: 'INT 2026-0842',
  ativo: true,
};
const anterior = {
  id: 'anterior',
  paciente_id: paciente.id,
  profissional_id: 'rafael',
  profissionais: { nome: 'Rafael Lima' },
  perfil_formulario: 'enfermeiro',
  tipo_ficha: 'clinica',
  estado_geral: 'Estável',
  data_hora: '2026-12-11T06:45:00-03:00',
  rascunho: false,
  observacao: 'Consciente e orientada, em repouso. Sem novas intercorrências no último plantão.',
  ficha: { nivel_dependencia: 'Intermediários', mobilidade: 'Com auxílio' },
};
const rascunho = {
  ...anterior,
  id: 'rascunho',
  profissional_id: profissional.id,
  profissionais: { nome: profissional.nome },
  data_hora: '2026-12-11T09:10:00-03:00',
  rascunho: true,
  observacao: 'Paciente em repouso. Sem intercorrências observadas até o momento.',
};
export let registros = [
  rascunho,
  anterior,
  ...Array.from({ length: 4 }, (_, i) => ({
    ...anterior,
    id: `historico-${i}`,
    data_hora: `2026-12-${10 - i}T18:45:00-03:00`,
    observacao: 'Sem intercorrências. Checklist do turno recebido.',
  })),
];
export let cuidados = [
  {
    id: 'acesso',
    passagem_id: anterior.id,
    descricao: 'Conferir acesso venoso',
    prioridade: 'critico',
    registrado_por: 'rafael',
    confirmado: true,
    confirmacoes: [{ confirmado_em: '2026-12-11T07:05:00-03:00', profissionais: { nome: 'Camila' } }],
  },
  {
    id: 'curativo',
    passagem_id: anterior.id,
    descricao: 'Reavaliar condição do curativo',
    prioridade: 'rotina',
    registrado_por: 'rafael',
    confirmado: false,
  },
];
export function configurar(cenario) {
  if (cenario === 'criticos') {
    registros = registros.filter((p) => !p.rascunho);
    cuidados[0].confirmado = false;
    cuidados.push({
      id: 'antigo',
      passagem_id: 'historico-0',
      descricao: 'Cuidado crítico antigo ainda pendente',
      prioridade: 'critico',
      registrado_por: 'rafael',
      confirmado: false,
    });
  }
  if (cenario === 'finalizado') registros[0].rascunho = false;
  if (cenario === 'sem-registro') registros = registros.filter((p) => !p.rascunho);
  if (cenario === 'outro-rascunho') registros[0].profissional_id = 'outro';
}
export const passagensApi = {
  listByPaciente: async () => [...registros],
  remove: async (id) => {
    registros = registros.filter((p) => p.id !== id);
  },
  create: async (dados) => {
    const p = { ...dados, id: 'novo', profissional_id: profissional.id, data_hora: new Date().toISOString() };
    registros.unshift(p);
    return p;
  },
  update: async (id, dados) => {
    const p = registros.find((p) => p.id === id);
    Object.assign(p, dados);
    return p;
  },
};
export const checklistApi = {
  listByPaciente: async () => [...cuidados],
  listByPassagem: async (id) => cuidados.filter((c) => c.passagem_id === id),
  confirm: async (id) => {
    const c = cuidados.find((c) => c.id === id);
    c.confirmado = true;
    c.confirmacoes = [
      {
        confirmado_por: profissional.id,
        confirmado_em: new Date().toISOString(),
        profissionais: { nome: profissional.nome },
      },
    ];
  },
};
export const pacientesApi = {
  listBySetor: async () => [
    {
      ...paciente,
      ultima: registros.find((p) => !p.rascunho),
      registros,
      checklistAnterior: { total: 1, criticos: 0 },
      checklistPendente: { total: 1, criticos: 0 },
    },
    {
      ...paciente,
      id: 'joao',
      identificacao: 'João Carvalho',
      leito: '14B',
      data_nascimento: '1972-01-01',
      codigo_internacao: 'INT 2026-0845',
      registros: [anterior],
      ultima: anterior,
      checklistAnterior: { total: 1, criticos: 1 },
      checklistPendente: { total: 1, criticos: 1 },
    },
    {
      ...paciente,
      id: 'ana',
      identificacao: 'Ana Beatriz Souza',
      leito: '16A',
      data_nascimento: '1984-01-01',
      codigo_internacao: 'INT 2026-0848',
      registros: [{ ...rascunho, id: 'ana-atual', rascunho: false }, anterior],
      ultima: anterior,
      checklistAnterior: { total: 0, criticos: 0 },
      checklistPendente: { total: 0, criticos: 0 },
    },
  ],
  desativar: async () => {},
};
export const getMeuProfissionalId = async () => profissional.id;
export const getPerfilFormularioAtual = async () => 'enfermeiro';
export const ESTADOS_GERAIS = ['Estável', 'Atenção', 'Crítico'];
export const STATUS_PENDENCIA = { ABERTA: 'pendente', CONCLUIDA: 'concluida' };
export const gerarRelatorioPaciente = async () => {
  window.__pdfConsultado = true;
};
export const useAuth = () => ({
  profissional,
  session: { user: { id: 'auth', email: 'sintetico@example.invalid' } },
});

// Consulta de setores para renderizar a tela inicial real sem rede.
export const supabase = { from(tabela) {
  const consulta = {
    select() { return consulta; }, eq() { return consulta; }, order() { return consulta; },
    then(resolve, reject) { return Promise.resolve({ data: tabela === 'profissional_setor' ? [{ setor: { ...setor, ativo: true } }] : [{ ...setor, ativo: true }] }).then(resolve, reject); },
  };
  return consulta;
} };
