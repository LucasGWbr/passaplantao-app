import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { erroDeConexao, normalizarErro } from '../utils/erros';

const emAndamento = new Map();

async function chaveDoPaciente(pacienteId) {
  if (!pacienteId) throw new Error('Paciente não informado.');
  const { data, error } = await supabase.auth.getSession();
  if (error) throw normalizarErro(error);
  if (!data?.session?.user?.id) throw new Error('Entre novamente para salvar a passagem.');
  return `passagem-pendente:${data.session.user.id}:${pacienteId}`;
}

async function lerPendente(chave) {
  const valor = await AsyncStorage.getItem(chave);
  if (!valor) return null;
  const pendente = JSON.parse(valor);
  if (!pendente.operacaoId || !pendente.dados?.paciente_id) {
    throw new Error('Não foi possível recuperar o salvamento pendente. Seus dados foram preservados neste aparelho.');
  }
  return pendente;
}

export async function salvamentoPendente(pacienteId) {
  return lerPendente(await chaveDoPaciente(pacienteId));
}

async function enviar(chave, pendente, primeiraTentativa = false) {
  let resposta;
  try {
    resposta = await supabase.rpc('pp_salvar_passagem', {
      p_operacao_id: pendente.operacaoId,
      p_passagem_id: pendente.passagemId,
      p_dados: pendente.dados,
    });
  } catch (error) {
    // Sem resposta não há como saber se houve commit: preserve a operação exata.
    throw normalizarErro(error);
  }
  if (resposta.error) {
    const { error, status } = resposta;
    const rejeitado = !erroDeConexao(error) && (Boolean(error.code)
      || (status >= 400 && status < 500 && status !== 408 && status !== 429));
    // Em uma repetição, um erro de sessão/permissão pode acontecer antes da
    // consulta ao recibo de um commit anterior. Só PP001 comprova sua ausência.
    if (error.code === 'PP001' || (primeiraTentativa && rejeitado)) {
      await AsyncStorage.removeItem(chave);
    }
    throw normalizarErro(error);
  }
  if (!resposta.data?.id) {
    throw new Error('O servidor não confirmou o salvamento. Tente novamente para verificar o resultado.');
  }
  await AsyncStorage.removeItem(chave);
  return resposta.data;
}

async function exclusivo(chave, executar) {
  if (emAndamento.has(chave)) return emAndamento.get(chave);
  const operacao = executar();
  emAndamento.set(chave, operacao);
  try {
    return await operacao;
  } finally {
    if (emAndamento.get(chave) === operacao) emAndamento.delete(chave);
  }
}

export async function salvarPassagem(passagemId, dados) {
  const chave = await chaveDoPaciente(dados.paciente_id);
  return exclusivo(chave, async () => {
    if (await lerPendente(chave)) {
      throw new Error('Existe um salvamento aguardando confirmação. Verifique o resultado antes de editar ou criar outra passagem.');
    }
    const pendente = {
      operacaoId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`,
      passagemId: passagemId ?? null,
      dados: JSON.parse(JSON.stringify(dados)),
    };
    // Persistir antes da chamada protege também a retomada após fechar o app.
    await AsyncStorage.setItem(chave, JSON.stringify(pendente));
    return enviar(chave, pendente, true);
  });
}

export async function repetirSalvamento(pacienteId) {
  const chave = await chaveDoPaciente(pacienteId);
  return exclusivo(chave, async () => {
    const pendente = await lerPendente(chave);
    if (!pendente) throw new Error('Não existe salvamento pendente para este paciente.');
    return enviar(chave, pendente);
  });
}
