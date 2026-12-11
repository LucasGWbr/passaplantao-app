import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import NavegacaoInferior from '../components/NavegacaoInferior';
import AvatarPerfil from '../components/AvatarPerfil';
import FormScrollView from '../components/FormScrollView';
import SeletorTema from '../components/SeletorTema';
import { useAuth } from '../context/AuthContext';
import { useTema } from '../context/TemaContext';
import { supabase } from '../lib/supabase';
import { fontes, radius, space } from '../theme.js';

function mensagem(erro) {
  if (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(erro?.code)) {
    return 'A edição do perfil ainda precisa ser habilitada no servidor.';
  }
  return erro?.code === '22023' ? erro.message : 'Não foi possível atualizar seu perfil. Tente novamente.';
}

export default function PerfilScreen({ navigation }) {
  const { session, profissional, signOut, atualizarMeuPerfil } = useAuth();
  const { colors, estilos: s } = useTema(criarEstilos);
  const [form, setForm] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState(null);
  const pendente = useRef(false);
  const email = session?.user?.email ?? profissional?.email;

  async function editar() {
    if (pendente.current || !profissional?.id) return;
    pendente.current = true;
    setOcupado(true);
    setErro(null);
    try {
      const { data, error } = await supabase.from('profissional_contato')
        .select('telefone').eq('profissional_id', profissional.id).maybeSingle();
      if (error) throw error;
      setForm({ nome: profissional.nome ?? '', telefone: data?.telefone ?? '' });
    } catch (error) {
      setErro(mensagem(error));
    } finally {
      pendente.current = false;
      setOcupado(false);
    }
  }

  async function salvar() {
    if (pendente.current || !form) return;
    const nome = form.nome.trim();
    const telefone = form.telefone.trim();
    if (!nome) return setErro('Informe seu nome.');
    if (telefone && (!/^[+0-9() .-]+$/.test(telefone) || !/[0-9]/.test(telefone))) {
      return setErro('Informe um telefone válido.');
    }
    pendente.current = true;
    setOcupado(true);
    setErro(null);
    try {
      await atualizarMeuPerfil({ nome, telefone: telefone || null });
      setForm(null);
    } catch (error) {
      setErro(mensagem(error));
    } finally {
      pendente.current = false;
      setOcupado(false);
    }
  }

  async function sair() {
    if (pendente.current) return;
    pendente.current = true;
    setOcupado(true);
    try {
      await signOut();
    } catch {
      setErro('Não foi possível sair da conta. Tente novamente.');
    } finally {
      pendente.current = false;
      setOcupado(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}><FormScrollView style={s.pagina} contentContainerStyle={s.conteudo}>
      <View style={s.identidade}>
        <AvatarPerfil grande />
        <View style={s.dados}>
          <Text accessibilityRole="header" style={s.nome}>{profissional?.nome || 'Meu perfil'}</Text>
          {!!profissional?.funcao && <Text style={s.meta}>{profissional.funcao}</Text>}
          {!!email && <Text style={s.meta}>{email}</Text>}
        </View>
      </View>

      {form ? (
        <View style={s.card}>
          <Text accessibilityRole="header" style={s.titulo}>Editar informações</Text>
          <Text style={s.rotulo}>Nome</Text>
          <TextInput accessibilityLabel="Nome" style={s.input} value={form.nome} autoCapitalize="words"
            maxLength={120} editable={!ocupado} onChangeText={(nome) => setForm((atual) => ({ ...atual, nome }))} />
          <Text style={s.rotulo}>Telefone (opcional)</Text>
          <TextInput accessibilityLabel="Telefone (opcional)" style={s.input} value={form.telefone}
            keyboardType="phone-pad" autoComplete="tel" maxLength={32} editable={!ocupado}
            onChangeText={(telefone) => setForm((atual) => ({ ...atual, telefone }))} />
          <Pressable accessibilityRole="button" disabled={ocupado} style={s.principal} onPress={salvar}>
            {ocupado ? <ActivityIndicator color={colors.onAction} /> : <Text style={s.principalTexto}>Salvar informações</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" disabled={ocupado} style={s.acao}
            onPress={() => { setForm(null); setErro(null); }}>
            <Text style={s.acaoTexto}>Cancelar</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: ocupado || !profissional?.id, busy: ocupado }}
          disabled={ocupado || !profissional?.id} onPress={editar} style={[s.card, s.linha]}>
          <Text style={s.titulo}>Editar informações</Text>
          {ocupado ? <ActivityIndicator color={colors.primary} /> : <Text style={s.seta}>›</Text>}
        </Pressable>
      )}
      {!!erro && <Text accessibilityRole="alert" style={s.erro}>{erro}</Text>}

      <View style={s.card}>
        <Text accessibilityRole="header" style={s.titulo}>Aparência</Text>
        <SeletorTema />
      </View>
      <Pressable accessibilityRole="button" disabled={ocupado} style={s.acao} onPress={() => Alert.alert('Sair da conta?', undefined, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Sair da conta', style: 'destructive', onPress: sair },
      ])}>
        <Text style={s.erro}>Sair da conta</Text>
      </Pressable>
    </FormScrollView><NavegacaoInferior navigation={navigation} ativo="Perfil" /></View>
  );
}

const criarEstilos = (colors) => StyleSheet.create({
  pagina: { backgroundColor: colors.bg },
  conteudo: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 20, gap: space.lg },
  identidade: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingVertical: space.md },
  dados: { flex: 1, gap: space.xs },
  nome: { color: colors.text, fontFamily: fontes.bold, fontSize: 25, letterSpacing: -0.7 },
  meta: { color: colors.muted, fontFamily: fontes.regular, fontSize: 14 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  linha: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titulo: { color: colors.text, fontFamily: fontes.semibold, fontSize: 16, flexShrink: 1 },
  seta: { color: colors.primary, fontSize: 22 },
  rotulo: { color: colors.text, fontFamily: fontes.semibold, fontSize: 14 },
  input: { minHeight: 48, backgroundColor: colors.input, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: radius.sm, padding: space.md, color: colors.text, fontFamily: fontes.regular, fontSize: 16 },
  principal: { backgroundColor: colors.action, minHeight: 52, justifyContent: 'center', padding: space.md, borderRadius: radius.md },
  principalTexto: { color: colors.onAction, fontFamily: fontes.bold, fontSize: 15, textAlign: 'center' },
  acao: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  acaoTexto: { color: colors.primary, fontFamily: fontes.semibold, fontSize: 14 },
  erro: { color: colors.danger, fontFamily: fontes.semibold, fontSize: 14 },
});
