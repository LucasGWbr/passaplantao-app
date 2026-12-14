export function normalizarFuncaoFormulario(funcao) {
  const texto = String(funcao ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/\s+/g, ' ');
  if (/^enfermeir[oa]($|[^a-z])/.test(texto)) return 'enfermeiro';
  if (/^tecnic[oa](?: (?:(?:de|em) )?enfermagem)?$/.test(texto)) return 'tecnico';
  return null;
}

export function avaliacaoMaisRecente(passagens) {
  const instante = (passagem) => {
    const data = Date.parse(passagem.finalizada_em ?? passagem.data_hora);
    return Number.isFinite(data) ? data : -Infinity;
  };
  return passagens.filter((passagem) => passagem.ativo !== false && passagem.rascunho !== true && passagem.estado_geral != null)
    .sort((a, b) => instante(b) - instante(a) || String(b.id).localeCompare(String(a.id)))[0];
}
