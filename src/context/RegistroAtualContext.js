import { createContext, useContext, useState } from 'react';

const RegistroAtualContext = createContext(null);
// Uma finalização confirmada pelo servidor permanece identificada nesta sessão.
// Sem escala no modelo, não inferimos turno a partir da data de um registro antigo.
export function RegistroAtualProvider({ children }) {
  const [registros, setRegistros] = useState({});
  function marcarRegistro(pacienteId, profissionalId, registroId) {
    if (pacienteId && profissionalId && registroId)
      setRegistros((r) => ({ ...r, [`${pacienteId}:${profissionalId}`]: registroId }));
  }
  return (
    <RegistroAtualContext.Provider
      value={{
        registroId: (pacienteId, profissionalId) => registros[`${pacienteId}:${profissionalId}`],
        marcarRegistro,
      }}
    >
      {children}
    </RegistroAtualContext.Provider>
  );
}
export const useRegistroAtual = () => useContext(RegistroAtualContext);
