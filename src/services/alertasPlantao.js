import { supabase } from '../lib/supabase';

const ERRO_CONSULTA = 'Não foi possível verificar as pendências do plantão.';

function pendenteValido(paciente) {
  return paciente != null && (typeof paciente.id === 'string' || typeof paciente.id === 'number')
    && typeof paciente.codigo_internacao === 'string' && paciente.codigo_internacao.trim() !== ''
    && typeof paciente.identificacao === 'string' && typeof paciente.tem_rascunho === 'boolean'
    && (paciente.leito == null || typeof paciente.leito === 'string')
    && (paciente.setor == null || typeof paciente.setor === 'string');
}

function alertaValido(alerta) {
  if (!alerta || typeof alerta.ativo !== 'boolean' || !Array.isArray(alerta.pendentes)) return false;
  if (!alerta.ativo) return alerta.janela_id === null && alerta.pendentes.length === 0;
  return typeof alerta.janela_id === 'string' && alerta.janela_id.length > 0
    && Number.isFinite(Date.parse(alerta.inicio_turno)) && Number.isFinite(Date.parse(alerta.fim_turno))
    && alerta.pendentes.every(pendenteValido);
}

export async function buscarAlertaPlantao(signal) {
  try {
    const query = supabase.rpc('pp_alertas_fim_plantao');
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (!error && alertaValido(data)) return data;
  } catch {
    // A interface recebe uma mensagem sem detalhes de sessão nem dados clínicos.
  }
  throw new Error(ERRO_CONSULTA);
}
