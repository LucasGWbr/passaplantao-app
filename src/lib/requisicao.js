// Um timeout deixa o resultado da escrita incerto. A repetição usa a mesma chave
// no servidor; abortar o fetch não significa que a transação foi cancelada.
export async function fetchComTimeout(input, options = {}) {
  const controller = new AbortController();
  const abortar = () => controller.abort();
  options.signal?.addEventListener('abort', abortar, { once: true });
  if (options.signal?.aborted) controller.abort();
  const timeout = setTimeout(abortar, 20000);
  try {
    return await fetch(input, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abortar);
  }
}
