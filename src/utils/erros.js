export function erroDeConexao(error) {
  const detalhe = `${error?.message ?? ''} ${error?.details ?? ''}`;
  return error?.name === 'AbortError' || error?.code === 'CONEXAO_INDISPONIVEL'
    || /network request failed|failed to fetch|fetch failed|networkerror|load failed|network connection|internet connection|timed? ?out|timeout|aborted|network is offline/i.test(detalhe);
}

export function mensagemErro(error, fallback = 'Não foi possível concluir a operação. Tente novamente.') {
  if (erroDeConexao(error)) {
    return 'Não foi possível conectar ao servidor. Verifique sua conexão com a internet e tente novamente.';
  }
  if (error?.code === 'PGRST202') {
    return 'O servidor precisa ser atualizado para esta versão do aplicativo. Aplique a migração de passagens antes de tentar novamente.';
  }
  return error?.message || fallback;
}

export function normalizarErro(error) {
  const wrapped = new Error(mensagemErro(error));
  wrapped.code = erroDeConexao(error) ? 'CONEXAO_INDISPONIVEL' : error?.code;
  wrapped.details = error?.details;
  return wrapped;
}
