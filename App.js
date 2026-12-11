import { useCallback, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import { AuthProvider, useAuth } from "./src/context/AuthContext";
import { TemaProvider, useTema } from "./src/context/TemaContext";
import Abertura from "./src/components/Abertura";
import AppNavigator from "./src/navigation/AppNavigator";

function Conteudo() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const { loading } = useAuth();
  const { tema } = useTema();
  const [aberturaConcluida, setAberturaConcluida] = useState(false);
  const concluirAbertura = useCallback(() => setAberturaConcluida(true), []);

  return (
    <>
      <StatusBar style={tema === 'escuro' ? 'light' : 'dark'} />
      {aberturaConcluida ? <AppNavigator /> : (
        <Abertura pronto={!!tema && (fontsLoaded || !!fontError) && !loading} onConcluir={concluirAbertura} />
      )}
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <TemaProvider>
        <AuthProvider>
          <Conteudo />
        </AuthProvider>
      </TemaProvider>
    </SafeAreaProvider>
  );
}
