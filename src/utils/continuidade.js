// Não há escala/período de turno no modelo atual. Somente o rascunho próprio
// e compatível, ou o ID salvo nesta sessão, identifica o registro em curso.
export function selecionarContinuidade(registros, profissionalId, perfil, registroAtualId) {
  const visiveis = registros.filter((p) => p.ativo !== false);
  const finalizadas = visiveis.filter((p) => p.rascunho !== true);
  const proprioCompativel = (p) =>
    profissionalId != null &&
    !!perfil &&
    String(p.profissional_id) === String(profissionalId) &&
    (p.perfil_formulario == null || p.perfil_formulario === perfil);
  const atual =
    visiveis.find((p) => String(p.id) === String(registroAtualId) && proprioCompativel(p)) ??
    visiveis.find((p) => p.rascunho === true && proprioCompativel(p)) ??
    null;
  const anterior = finalizadas.find((p) => p.id !== atual?.id) ?? null; // mesma ordem do serviço
  return { anterior, atual, historico: visiveis.filter((p) => p.id !== anterior?.id && p.id !== atual?.id) };
}
export function criticosAnteriores(cuidados, registros) {
  const finalizadas = new Set(
    registros.filter((p) => p.ativo !== false && p.rascunho !== true).map((p) => String(p.id)),
  );
  return cuidados.filter(
    (c) =>
      finalizadas.has(String(c.passagem_id)) &&
      c.prioridade === 'critico' &&
      !c.confirmado &&
      !c.cancelado_em,
  );
}

export function idadePaciente(nascimento, hoje = new Date()) {
  if (!nascimento) return null;
  const data = new Date(`${String(nascimento).slice(0, 10)}T12:00:00`);
  if (!Number.isFinite(data.getTime()) || data > hoje) return null;
  const idade = hoje.getFullYear() - data.getFullYear();
  return (
    idade -
    Number(
      hoje.getMonth() < data.getMonth() ||
        (hoje.getMonth() === data.getMonth() && hoje.getDate() < data.getDate()),
    )
  );
}

export function horarioRegistro(data, hoje = new Date()) {
  if (!data) return '';
  const instante = new Date(data);
  if (!Number.isFinite(instante.getTime())) return '';
  return instante.toDateString() === hoje.toDateString()
    ? instante.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : instante.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
}
