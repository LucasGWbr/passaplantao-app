import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RegistroAtualProvider, useRegistroAtual } from '../../src/context/RegistroAtualContext';
import { TemaProvider } from '../../src/context/TemaContext';
import PacienteDetalhesScreen from '../../src/screens/PacienteDetalhesScreen';
import PacientesScreen from '../../src/screens/PacientesScreen';
import SetoresScreen from '../../src/screens/SetoresScreen';
import NovaPassagemScreen from '../../src/screens/NovaPassagemScreen';
import { paciente, setor, configurar, profissional } from './dados';
const params = new URLSearchParams(location.search);
localStorage.setItem('passaplantao:tema', params.get('tema') ?? 'branco');
configurar(params.get('cenario'));
function RegistroDaSessao() {
  const { marcarRegistro } = useRegistroAtual();
  useEffect(() => {
    marcarRegistro('ana', profissional.id, 'ana-atual');
    if (params.get('cenario') === 'finalizado') marcarRegistro(paciente.id, profissional.id, 'rascunho');
  }, []);
  return null;
}
function AppTeste() {
  const [rota, setRota] = useState({
    name: params.get('tela') === 'setores' ? 'Setores' : params.get('tela') === 'lista' ? 'Pacientes' : 'PacienteDetalhes',
    params: { paciente, setor },
  });
  const navigation = {
    navigate: (name, p) => setRota({ name, params: p }),
    goBack: () => setRota({ name: 'PacienteDetalhes', params: { paciente, setor } }),
    setOptions() {},
    getState: () => ({ routes: [{ name: 'Pacientes', params: { setor } }] }),
  };
  const Tela = rota.name === 'Setores' ? SetoresScreen :
    rota.name === 'NovaPassagem'
      ? NovaPassagemScreen
      : rota.name === 'Pacientes'
        ? PacientesScreen
        : PacienteDetalhesScreen;
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: innerWidth, height: innerHeight },
        insets: { top: 0, bottom: 0, left: 0, right: 0 },
      }}
    >
      <TemaProvider>
        <RegistroAtualProvider>
          <RegistroDaSessao />
          <Tela route={rota} navigation={navigation} />
        </RegistroAtualProvider>
      </TemaProvider>
    </SafeAreaProvider>
  );
}
createRoot(document.getElementById('root')).render(<AppTeste />);
