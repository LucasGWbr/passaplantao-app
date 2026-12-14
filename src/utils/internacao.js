export const CODIGO_INTERNACAO_INDISPONIVEL = 'ID de internação indisponível';
export const AVISO_MIGRACAO_INTERNACAO = 'A identificação desta internação não está disponível. Entre em contato com o suporte.';

export function dadosPessoaisParaInternacao(origem) {
  const { cpf, data_nascimento, nome_mae, genero } = origem ?? {};
  return Object.fromEntries(Object.entries({ cpf, data_nascimento, nome_mae, genero })
    .filter(([, valor]) => valor != null && valor !== ''));
}

export function codigoInternacao(internacao) {
  const codigo = internacao?.codigo_internacao;
  return typeof codigo === 'string' && codigo.trim() ? codigo : null;
}

export function filtrarInternacoes(internacoes, busca) {
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  if (!termo) return internacoes;
  return internacoes.filter((internacao) => [codigoInternacao(internacao), internacao.identificacao, internacao.leito]
    .filter(Boolean).join(' ').toLocaleLowerCase('pt-BR').includes(termo));
}
