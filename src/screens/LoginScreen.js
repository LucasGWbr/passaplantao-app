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
import { useAuth } from "../context/AuthContext";
import { cores, fontes } from "../theme.js";

export default function LoginScreen() {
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
        <View style={styles.logoCirculo}>
          <Text style={styles.logoIniciais}>PP</Text>
        </View>
      </View>

      <Text style={styles.titulo}>PassaPlantão</Text>
      <Text style={styles.slogan}>Comunicação que cuida.</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Email</Text>
        <TextInput
          style={styles.input}
          placeholder="nome@hospital.com"
          placeholderTextColor={cores.placeholder}
          autoCapitalize="none"
          keyboardType="email-address"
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
          placeholderTextColor={cores.placeholder}
          secureTextEntry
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

        <TouchableOpacity style={styles.botao} onPress={handleLogin} disabled={carregando}>
          {carregando ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.botaoTexto}>Entrar</Text>
          )}
        </TouchableOpacity>
      </View>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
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
  logo: { alignItems: "center", marginBottom: 20 },
  logoCirculo: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: cores.azul,
    alignItems: "center",
    justifyContent: "center",
  },
  logoIniciais: { color: "#FFFFFF", fontFamily: fontes.bold, fontSize: 20 },
  titulo: {
    fontSize: 26,
    fontFamily: fontes.bold,
    color: cores.azul,
    textAlign: "center",
  },
  slogan: {
    fontSize: 14,
    fontFamily: fontes.regular,
    fontStyle: "italic",
    color: cores.textoSecundario,
    textAlign: "center",
    marginBottom: 32,
  },
  card: {
    backgroundColor: cores.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: 20,
  },
  label: {
    fontSize: 13,
    fontFamily: fontes.medium,
    color: cores.texto,
    marginBottom: 6,
    marginTop: 4,
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: cores.textoSecundario,
    color: cores.texto,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: fontes.regular,
    marginBottom: 14,
  },
  erro: {
    color: cores.critico,
    fontSize: 13,
    fontFamily: fontes.medium,
    marginBottom: 10,
  },
  botao: {
    backgroundColor: cores.azul,
    borderRadius: 11,
    minHeight: 48,
    padding: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  botaoTexto: {
    color: "#FFFFFF",
    fontFamily: fontes.semibold,
    fontSize: 15,
    textAlign: 'center',
  },
});
