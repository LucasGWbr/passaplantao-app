import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, Alert, StyleSheet, RefreshControl, LayoutAnimation, Platform, UIManager, AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { passagensApi, checklistApi, getMeuProfissionalId, mensagemErro } from '../services/api';
import { erroDeConexao } from '../utils/erros';
import PassagemCard from '../components/PassagemCard';
import EstadoBadge from '../components/EstadoBadge';
import { colors, space, radius, shadow } from '../theme.js';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function PacienteDetalhesScreen({ route, navigation }) {
  const { paciente } = route.params;
  const insets = useSafeAreaInsets();
  const [passagens, setPassagens] = useState([]);
  const [alturaBotao, setAlturaBotao] = useState(56);
  const [loading, setLoading] = useState(true);
  const [erroConsulta, setErroConsulta] = useState(null);
  const [falhaTransitoria, setFalhaTransitoria] = useState(false);
  const tentativasAutomaticasRef = useRef(0);
  const [confirmandoIds, setConfirmandoIds] = useState([]);
  const confirmandoRef = useRef(new Set());
  const consultaRef = useRef(0);
  const focoRef = useRef(false);
  const abrindoRef = useRef(false);
  const [abrindoPassagem, setAbrindoPassagem] = useState(false);
  const [abertos, setAbertos] = useState({}); // { [passagemId]: true } só para o histórico
  const [itensChecklist, setItensChecklist] = useState([]);
  const [meuProfissionalId, setMeuProfissionalId] = useState(null);
  const load = useCallback(async ({ automatica = false } = {}) => {
    if (!automatica) tentativasAutomaticasRef.current = 0;
    const consulta = ++consultaRef.current;
    setLoading(true);
    try {
      const [lista, checklist, profissionalId] = await Promise.all([
        passagensApi.listByPaciente(paciente.id),
        checklistApi.listByPaciente(paciente.id),
        getMeuProfissionalId(),
      ]);
      if (consulta !== consultaRef.current) return false;
      setPassagens(lista);
      setItensChecklist(checklist);
      setMeuProfissionalId(profissionalId);
      setErroConsulta(null);
      setFalhaTransitoria(false);
      return { checklist };
    } catch (e) {
      if (consulta === consultaRef.current) {
        setErroConsulta(mensagemErro(e));
        setFalhaTransitoria(erroDeConexao(e));
      }
      return false;
    } finally {
      if (consulta === consultaRef.current) setLoading(false);
    }
  }, [paciente.id]);

  useFocusEffect(useCallback(() => {
    focoRef.current = true;
    load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => { focoRef.current = false; subscription.remove(); consultaRef.current += 1; };
  }, [load]));

  useEffect(() => {
    if (!erroConsulta || loading || !falhaTransitoria || tentativasAutomaticasRef.current >= 3) return;
    // Apenas leitura: ao voltar a rede, reconcilia confirmações com o servidor.
    const timer = setTimeout(() => {
      if (focoRef.current) {
        tentativasAutomaticasRef.current += 1;
        load({ automatica: true });
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [erroConsulta, falhaTransitoria, loading, load]);

  const toggleAberto = (id) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAbertos((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const confirmarItem = async (item) => {
    if (loading || erroConsulta || confirmandoRef.current.has(String(item.id))) return;
    confirmandoRef.current.add(String(item.id));
    setConfirmandoIds([...confirmandoRef.current]);
    try {
      await checklistApi.confirm(item.id);
      await load();
    } catch (e) {
      // A resposta pode ter se perdido depois do commit. Releia o estado real.
      const resultado = await load();
      const confirmado = resultado && resultado.checklist.some((atual) => String(atual.id) === String(item.id) && atual.confirmado);
      if (!confirmado) Alert.alert('Confirmação não verificada', mensagemErro(e));
    } finally {
      confirmandoRef.current.delete(String(item.id));
      setConfirmandoIds([...confirmandoRef.current]);
    }
  };

  const abrirPassagem = async () => {
    if (abrindoRef.current || loading || erroConsulta) return;
    abrindoRef.current = true;
    setAbrindoPassagem(true);
    try {
      // Um commit sem resposta pode ter criado os próprios críticos exibidos.
      // A recuperação da operação tem prioridade sobre iniciar outra passagem.
      if (await passagensApi.salvamentoPendente(paciente.id)) {
        navigation.navigate('NovaPassagem', { paciente });
        return;
      }
      const rascunho = passagens.find((p) => p.rascunho && String(p.profissional_id) === String(meuProfissionalId));
      if (!rascunho && await checklistApi.hasCriticalPending(paciente.id)) {
        Alert.alert('Há itens críticos pendentes', 'Confirme todos os itens críticos das passagens anteriores antes de iniciar uma nova passagem.');
        return;
      }
      navigation.navigate('NovaPassagem', { paciente, passagem: rascunho });
    } catch (error) {
      setErroConsulta(mensagemErro(error));
      setFalhaTransitoria(erroDeConexao(error));
    } finally {
      abrindoRef.current = false;
      setAbrindoPassagem(false);
    }
  };

  const editarPassagem = (passagem) => navigation.navigate('NovaPassagem', { paciente, passagem });
  const excluirPassagem = (passagem) => Alert.alert('Arquivar rascunho', 'O registro deixará de aparecer na consulta, mas todo o histórico será preservado. Confirma?', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Arquivar', style: 'destructive', onPress: async () => {
      try { await passagensApi.remove(passagem.id); await load(); }
      catch (e) { Alert.alert('Erro ao excluir passagem', e.message); }
    } },
  ]);

  const rascunhos = passagens.filter((p) => p.rascunho === true);
  const finalizadas = passagens.filter((p) => p.rascunho !== true);
  const ultima = finalizadas[0];
  const historico = finalizadas.slice(1);

  const cardProps = (item) => ({
    item,
    cuidados: itensChecklist.filter((check) => String(check.passagem_id) === String(item.id)),
    profissionalId: meuProfissionalId,
    onConfirmar: confirmarItem,
    confirmandoIds,
    bloquearConfirmacoes: loading || !!erroConsulta || !meuProfissionalId,
    onEdit: !loading && !erroConsulta && item.rascunho === true && paciente.ativo !== false && String(item.profissional_id) === String(meuProfissionalId) ? editarPassagem : null,
    onDelete: !loading && !erroConsulta && item.rascunho === true && String(item.profissional_id) === String(meuProfissionalId) && !itensChecklist.some((check) => String(check.passagem_id) === String(item.id)) ? excluirPassagem : null,
  });

  const Header = () => (
    <View>
      <View style={s.pacienteCard}>
        <View style={{ flex: 1 }}>
          <Text style={s.nome}>{paciente.identificacao}</Text>
          {!!paciente.leito && <Text style={s.leito}>Leito {paciente.leito}</Text>}
        </View>
        <EstadoBadge estado={ultima?.estado_geral} />
      </View>

      {!!erroConsulta && <View style={s.erroConsulta} accessibilityLiveRegion="polite">
        <Text style={s.erroTexto}>{erroConsulta}</Text>
        {passagens.length > 0 && <Text style={s.erroTexto}>Os dados exibidos podem estar desatualizados.</Text>}
        <TouchableOpacity disabled={loading} onPress={load}><Text style={s.tentarNovamente}>{loading ? 'Consultando...' : 'Tentar novamente'}</Text></TouchableOpacity>
      </View>}
      {rascunhos.length > 0 && <Text style={s.secao}>Em preenchimento ({rascunhos.length})</Text>}
      {rascunhos.map((item) => <PassagemCard key={item.id} {...cardProps(item)} expandido={!!abertos[item.id]} onToggle={() => toggleAberto(item.id)} />)}
      <Text style={s.secao}>Última passagem finalizada</Text>
      {ultima ? (
        <PassagemCard {...cardProps(ultima)} destaque />
      ) : (
        !loading && !erroConsulta && <Text style={s.empty}>Nenhuma passagem finalizada. Os rascunhos podem ser continuados durante o plantão.</Text>
      )}


      {historico.length > 0 && <Text style={s.secao}>Passagens anteriores ({historico.length})</Text>}
    </View>
  );

  return (
    <View style={s.container}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={historico}
        keyExtractor={(i) => i.id}
        contentContainerStyle={[s.list, { paddingBottom: paciente.ativo !== false ? insets.bottom + alturaBotao + space.lg * 3 : insets.bottom + space.lg }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ListHeaderComponent={Header}
        renderItem={({ item }) => (
          <PassagemCard {...cardProps(item)} expandido={!!abertos[item.id]} onToggle={() => toggleAberto(item.id)} />
        )}
      />

      {paciente.ativo !== false && <TouchableOpacity
        style={[s.fab, { bottom: insets.bottom + space.lg }, (loading || erroConsulta || abrindoPassagem) && { opacity: 0.5 }]}
        onLayout={(event) => setAlturaBotao(event.nativeEvent.layout.height)}
        accessibilityRole="button"
        disabled={loading || !!erroConsulta || abrindoPassagem}
        onPress={abrirPassagem}
      >
        <Text style={s.fabText}>{passagens.some((p) => p.rascunho && String(p.profissional_id) === String(meuProfissionalId)) ? 'Continuar rascunho' : '+ Nova passagem'}</Text>
      </TouchableOpacity>}


    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: space.lg, width: '100%', maxWidth: 720, alignSelf: 'center' },
  pacienteCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, marginBottom: space.xl, borderWidth: 1, borderColor: colors.border, ...shadow },
  nome: { fontSize: 22, fontFamily: 'Inter_700Bold', color: colors.text },
  leito: { color: colors.muted, marginTop: 2 },
  secao: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 26, color: colors.primary, marginBottom: space.sm, marginTop: space.xs },
  empty: { textAlign: 'center', marginVertical: space.xl, color: colors.muted },
  erroConsulta: { backgroundColor: '#FFFBEB', borderRadius: radius.md, padding: space.md, marginBottom: space.lg, gap: space.sm },
  erroTexto: { color: colors.text, fontSize: 15, lineHeight: 22 },
  tentarNovamente: { color: colors.primary, fontFamily: 'Inter_700Bold', paddingVertical: space.sm },
  fab: { position: 'absolute', right: space.lg, backgroundColor: colors.primary, paddingHorizontal: space.xl, paddingVertical: 14, borderRadius: radius.pill, ...shadow, shadowOpacity: 0.25 },
  fabText: { color: '#fff', fontFamily: 'Inter_700Bold', fontSize: 15 },
});
