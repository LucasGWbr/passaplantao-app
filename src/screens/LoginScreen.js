import { useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import FormScrollView from '../components/FormScrollView';
import Marca from '../components/Marca';
import { useAuth } from "../context/AuthContext";
import { useTema } from '../context/TemaContext';
import { fontes, radius } from "../theme.js";

export default function LoginScreen() {
  const { tema, colors, estilos: styles } = useTema(criarEstilos);
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const senhaInput = useRef(null);

  async function handleLogin() {
    if (!email || !senha) {
      setErro("Preencha email e senha.");
      return;
    }
    setErro(null);
    setCarregando(true);
    const { error } = await signIn(email.trim(), senha);
    setCarregando(false);
    if (error) {
      setErro("Email ou senha inválidos.");
    }
  }

  return (
    <FormScrollView style={styles.container} edges={['top', 'left', 'right']} contentContainerStyle={styles.scrollContent}>
      <View style={styles.logo}>
        <Marca />
      </View>

      <Text style={styles.slogan}>Comunicação que cuida.</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Email</Text>
        <TextInput
          style={styles.input}
          placeholder="nome@hospital.com"
          placeholderTextColor={colors.placeholder}
          autoCapitalize="none"
          keyboardType="email-address"
          keyboardAppearance={tema === 'escuro' ? 'dark' : 'light'}
          value={email}
          onChangeText={setEmail}
          autoCorrect={false}
          autoComplete="email"
          accessibilityLabel="Email"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => senhaInput.current?.focus()}
        />

        <Text style={styles.label}>Senha</Text>
        <TextInput
          ref={senhaInput}
          style={styles.input}
          placeholder="Sua senha"
          placeholderTextColor={colors.placeholder}
          secureTextEntry
          keyboardAppearance={tema === 'escuro' ? 'dark' : 'light'}
          value={senha}
          onChangeText={setSenha}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          accessibilityLabel="Senha"
          returnKeyType="go"
          onSubmitEditing={() => { if (!carregando) handleLogin(); }}
        />

        {erro && <Text style={styles.erro}>{erro}</Text>}

        <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: carregando, busy: carregando }} style={styles.botao} onPress={handleLogin} disabled={carregando}>
          {carregando ? (
            <ActivityIndicator color={colors.onAction} />
          ) : (
            <Text style={styles.botaoTexto}>Entrar</Text>
          )}
        </TouchableOpacity>
      </View>
    </FormScrollView>
  );
}

const criarEstilos = (colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 24,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  logo: { alignItems: "center", marginBottom: 10 },
  slogan: {
    fontSize: 14,
    fontFamily: fontes.regular,
    color: colors.muted,
    textAlign: "center",
    marginBottom: 32,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  label: {
    fontSize: 13,
    fontFamily: fontes.medium,
    color: colors.text,
    marginBottom: 6,
    marginTop: 4,
  },
  input: {
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    color: colors.text,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: fontes.regular,
    marginBottom: 14,
  },
  erro: {
    color: colors.danger,
    fontSize: 13,
    fontFamily: fontes.medium,
    marginBottom: 10,
  },
  botao: {
    backgroundColor: colors.action,
    borderRadius: radius.md,
    minHeight: 52,
    padding: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  botaoTexto: {
    color: colors.onAction,
    fontFamily: fontes.semibold,
    fontSize: 15,
    textAlign: 'center',
  },
});
