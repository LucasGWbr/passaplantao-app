import { useCallback, useRef, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, AppState } from "react-native";
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from "@react-navigation/native";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import { useTema } from '../context/TemaContext';
import { fontes, radius } from "../theme.js";
import CabecalhoApp from '../components/CabecalhoApp';
import NavegacaoInferior from '../components/NavegacaoInferior';
import AvatarPerfil from '../components/AvatarPerfil';

import { podeAdministrar } from '../utils/permissoes';

export default function SetoresScreen({ navigation }) {
  const { colors, estilos: styles } = useTema(criarEstilos);
  const { profissional } = useAuth();
  const [setores, setSetores] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erroConsulta, setErroConsulta] = useState(null);
  const consultaRef = useRef(0);
  const perfilGestor = podeAdministrar(profissional);
  const perfilCoordenacao = perfilGestor;

  const carregarSetores = useCallback(async () => {
    if (!profissional) { setCarregando(false); return; }
    const consulta = ++consultaRef.current;
    setCarregando(true);
    try {
      const { data, error } = perfilGestor
        ? await supabase.from('setores').select('id,nome,ativo').eq('ativo', true).order('nome')
        : await supabase
      .from("profissional_setor")
      .select("setor:setores(id, nome, ativo)")
      .eq("profissional_id", profissional.id).eq("ativo", true);

      if (error) throw error;
      if (consulta !== consultaRef.current) return;
      setSetores(perfilGestor ? data ?? [] : (data ?? []).map((item) => item.setor).filter((setor) => setor?.ativo));
      setErroConsulta(null);
    } catch (error) {
      if (consulta === consultaRef.current) setErroConsulta(mensagemErro(error));
    } finally {
      if (consulta === consultaRef.current) setCarregando(false);
    }
  }, [profissional, perfilGestor]);

  useFocusEffect(
    useCallback(() => {
      carregarSetores();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') carregarSetores();
      });
      return () => { subscription.remove(); consultaRef.current += 1; };
    }, [carregarSetores])
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topo}><CabecalhoApp navigation={navigation} /></View>
      <FlatList
        contentInsetAdjustmentBehavior="never"
        data={setores}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.lista}
        ListHeaderComponent={<>
          {!!profissional?.nome && <Text style={styles.saudacao}>Olá, {profissional.nome.split(" ")[0]}</Text>}
          <Text accessibilityRole="header" style={styles.titulo}>Selecione o setor</Text>
          {perfilCoordenacao && <TouchableOpacity style={styles.gerenciarFuncionarios} onPress={() => navigation.navigate('Administracao')}>
            <Text style={styles.gerenciarLeitosTexto}>Painel de administração</Text>
          </TouchableOpacity>}
        </>}
        ListEmptyComponent={carregando
          ? <ActivityIndicator style={styles.vazio} color={colors.primary} />
          : <Text style={styles.vazio}>Nenhum setor vinculado a este profissional.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <TouchableOpacity style={styles.cardPrincipal} onPress={() => navigation.navigate("Pacientes", { setor: item })}>
              <Text style={styles.cardTitulo}>{item.nome}</Text>
              <Text style={styles.cardSeta}>›</Text>
            </TouchableOpacity>
            {perfilGestor && (
              <TouchableOpacity style={styles.gerenciarLeitos} onPress={() => navigation.navigate('Leitos', { setor: item })}>
                <Text style={styles.gerenciarLeitosTexto}>Leitos</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      />

      <NavegacaoInferior navigation={navigation} ativo="Setores" />
    </SafeAreaView>
  );
}

const criarEstilos = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  lista: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 24, width: '100%', maxWidth: 720, alignSelf: 'center' },
  topo: { paddingHorizontal: 20, width: '100%', maxWidth: 720, alignSelf: 'center' },
  saudacao: { color: colors.muted, fontSize: 14, fontFamily: fontes.semibold, marginBottom: 6 },
  titulo: { color: colors.text, fontSize: 31, letterSpacing: -1.1, fontFamily: fontes.bold, marginBottom: 20 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: 18,
    paddingHorizontal: 18,
    marginBottom: 10,
  },
  cardPrincipal: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gerenciarLeitos: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 12, paddingTop: 10 },
  gerenciarFuncionarios: { alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, marginBottom: 14, backgroundColor: colors.surface },
  gerenciarLeitosTexto: { color: colors.primary, fontSize: 13, fontFamily: fontes.semibold },
  cardTitulo: { flex: 1, marginRight: 12, color: colors.text, fontSize: 16, fontFamily: fontes.semibold },
  cardSeta: { color: colors.primary, fontSize: 20, fontFamily: fontes.regular },
  vazio: { color: colors.muted, fontFamily: fontes.regular, marginTop: 20, textAlign: "center" },
});
