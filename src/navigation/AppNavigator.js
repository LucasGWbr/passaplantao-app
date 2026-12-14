import { View, ActivityIndicator } from "react-native";
import { NavigationContainer, DarkTheme, DefaultTheme } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useAuth } from "../context/AuthContext";
import { useTema } from "../context/TemaContext";
import { fontes } from "../theme.js";
import { RegistroAtualProvider } from '../context/RegistroAtualContext';
import AlertaPlantao from '../components/AlertaPlantao';

import LoginScreen from "../screens/LoginScreen";
import SetoresScreen from "../screens/SetoresScreen";
import PacientesScreen from "../screens/PacientesScreen";
import PacienteDetalhesScreen from "../screens/PacienteDetalhesScreen";
import NovaPassagemScreen from "../screens/NovaPassagemScreen";
import PacienteFormScreen from '../screens/PacienteFormScreen';
import LeitosScreen from '../screens/LeitosScreen';
import AdministracaoScreen from '../screens/AdministracaoScreen';
import FuncionariosScreen from '../screens/FuncionariosScreen';
import PerfilScreen from '../screens/PerfilScreen';


const Stack = createNativeStackNavigator();

const opcoesHeader = { headerTitle: "" };

export default function AppNavigator() {
  const { session, loading } = useAuth();
  const { tema, colors, movimentoReduzido } = useTema();
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const temaBase = tema === 'escuro' ? DarkTheme : DefaultTheme;
  const temaNavegacao = {
    ...temaBase,
    colors: {
      ...temaBase.colors,
      primary: colors.primary,
      background: colors.bg,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
  };

  const navegacao = (
    <NavigationContainer theme={temaNavegacao}>
      <Stack.Navigator screenOptions={{
        headerTransparent: false,
        headerLargeTitle: false,
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.primary,
        headerTitleStyle: { fontFamily: fontes.semibold, color: colors.text },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: movimentoReduzido ? 'none' : 'fade_from_bottom',
        animationDuration: 280,
      }}>
        {!session ? (
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        ) : (
          <>
            <Stack.Screen name="Setores" component={SetoresScreen} options={{ headerShown: false }} />
            <Stack.Screen name="Perfil" component={PerfilScreen} options={{ title: 'Meu perfil' }} />
            <Stack.Screen name="Pacientes" component={PacientesScreen} options={{ headerShown: false }} />
            <Stack.Screen
              name="PacienteDetalhes"
              component={PacienteDetalhesScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen name="NovaPassagem" component={NovaPassagemScreen} options={opcoesHeader} />
            <Stack.Screen name="PacienteForm" component={PacienteFormScreen} options={{ title: 'Paciente' }} />
            <Stack.Screen name="Leitos" component={LeitosScreen} options={{ title: 'Leitos do setor' }} />
            <Stack.Screen name="Administracao" component={AdministracaoScreen} options={{ title: 'Administração' }} />
            <Stack.Screen name="Funcionarios" component={FuncionariosScreen} options={{ title: 'Funcionários' }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );

  return (
    <>
      <RegistroAtualProvider key={`registros:${session?.user?.id ?? 'sem-sessao'}`}>{navegacao}</RegistroAtualProvider>
      {session?.user?.id && <AlertaPlantao key={session.user.id} usuarioId={session.user.id} />}
    </>
  );
}
