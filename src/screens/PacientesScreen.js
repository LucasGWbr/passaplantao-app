import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, TextInput, FlatList, TouchableOpacity, Pressable, Alert, StyleSheet, RefreshControl, Keyboard, KeyboardAvoidingView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pacientesApi } from '../services/api';
import EstadoBadge from '../components/EstadoBadge';
import AvatarPerfil from '../components/AvatarPerfil';
import Marca from '../components/Marca';
import { useTema } from '../context/TemaContext';
import { fontes, marca, space, radius, shadow, estadoVisual, formatData } from '../theme.js';
import { AVISO_MIGRACAO_INTERNACAO, CODIGO_INTERNACAO_INDISPONIVEL, codigoInternacao, filtrarInternacoes } from '../utils/internacao';

export default function PacientesScreen({ route, navigation }) {
  const { colors, estilos: s } = useTema(criarEstilos);
  const { setor } = route.params; // { id, nome }
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const [pacientes, setPacientes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filtro, setFiltro] = useState('ativos');
  const [busca, setBusca] = useState('');
  const [somentePendentes, setSomentePendentes] = useState(false);
  const [alturaBotao, setAlturaBotao] = useState(56);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPacientes(await pacientesApi.listBySetor(setor.id, filtro));
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
    }
  }, [setor.id, filtro]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const resumo = useMemo(() => {
    const m = new Map();
    pacientes.forEach((p) => {
      const v = estadoVisual(p.avaliacao?.estado_geral, colors);
      const cur = m.get(v.cor) ?? { ...v, n: 0 };
      cur.n += 1;
      m.set(v.cor, cur);
    });
    return [...m.values()];
  }, [pacientes, colors]);

  const encerrarAtendimento = (p, motivo) =>
    Alert.alert(motivo === 'óbito' ? 'Registrar óbito' : 'Dar alta', `Confirmar ${motivo} na internação ${codigoInternacao(p) ?? 'selecionada'} de ${p.identificacao}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Confirmar',
        style: 'destructive',
        onPress: async () => {
          try {
            await pacientesApi.desativar(p.id);
            setPacientes((prev) => prev.filter((x) => x.id !== p.id));
          } catch (e) {
            Alert.alert('Erro', e.message);
          }
        },
      },
    ]);

  const pacientesVisiveis = useMemo(() => filtrarInternacoes(pacientes, busca), [pacientes, busca]);
  const faltaCodigo = pacientes.some((internacao) => !codigoInternacao(internacao));

  const listaFinal = useMemo(() => somentePendentes
    ? pacientesVisiveis.filter((p) => p.checklistPendente?.total > 0)
    : pacientesVisiveis, [pacientesVisiveis, somentePendentes]);

  const Header = () =>
    pacientes.length ? (
      <View style={s.resumoRow}>
        {resumo.map((r) => (
          <View key={r.cor} style={[s.resumoChip, { backgroundColor: r.fundo }]}>
            <View style={[s.dot, { backgroundColor: r.cor }]} />
            <Text style={[s.resumoTxt, { color: r.cor }]}>{r.n} {r.rotulo}</Text>
          </View>
        ))}
      </View>
    ) : null;

  return (
    <KeyboardAvoidingView style={s.container} behavior="padding" keyboardVerticalOffset={headerHeight}>
    <View style={s.container}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        data={listaFinal}
        keyExtractor={(i) => i.id}
        contentContainerStyle={[s.list, { paddingBottom: insets.bottom + alturaBotao + space.lg * 3 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.primary} colors={[colors.primary]} progressBackgroundColor={colors.surface} />}
        ListHeaderComponent={(
          <View>
            <View style={s.topo}>
              <AvatarPerfil onPress={() => navigation.navigate('Perfil')} />
              <Marca />
            </View>
            <View style={s.setor}>
              <View pointerEvents="none" style={s.anel} />
              <Text style={s.setorRotulo}>Setor</Text>
              <Text accessibilityRole="header" style={s.setorNome}>{setor.nome}</Text>
            </View>
            <Text accessibilityRole="header" style={s.secao}>Pacientes</Text>
            <TextInput
              style={s.search}
              value={busca}
              onChangeText={setBusca}
              placeholder="Buscar por ID, nome ou leito"
              placeholderTextColor={colors.placeholder}
              accessibilityLabel="Buscar internações por ID, nome ou leito"
              returnKeyType="search"
              onSubmitEditing={Keyboard.dismiss}
            />
            {faltaCodigo && <Text accessibilityRole="alert" style={s.avisoCodigo}>{AVISO_MIGRACAO_INTERNACAO}</Text>}
            <View style={s.filters}>
              {[['ativos', 'Ativas'], ['desativados', 'Alta/óbito'], ['todos', 'Todas']].map(([value, label]) => (
                <TouchableOpacity key={value} onPress={() => setFiltro(value)} style={[s.filterChip, filtro === value && s.filterChipSelected]}>
                  <Text style={[s.filterText, filtro === value && s.filterTextSelected]}>{label}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity onPress={() => setSomentePendentes((value) => !value)} style={[s.filterChip, somentePendentes && s.filterChipSelected]}>
                <Text style={[s.filterText, somentePendentes && s.filterTextSelected]}>Com checklist pendente</Text>
              </TouchableOpacity>
            </View>
            <Header />
          </View>
        )}
        ListEmptyComponent={!loading && <Text style={s.empty}>{somentePendentes ? 'Nenhuma internação com checklist pendente.' : busca ? 'Nenhuma internação encontrada.' : 'Nenhuma internação neste filtro.'}</Text>}
        renderItem={({ item }) => {
          const v = estadoVisual(item.avaliacao?.estado_geral, colors);
          const avaliacaoAnterior = item.avaliacao && String(item.avaliacao.passagem_id) !== String(item.ultima?.id);
          return (
            <Pressable
              style={({ pressed }) => [s.card, { borderLeftColor: v.cor }, pressed && { opacity: 0.85 }]}
              onPress={() => navigation.navigate('PacienteDetalhes', { paciente: item })}
            >
              <View style={s.identificacao}>
                <View style={s.dadosPaciente}>
                  <Text accessibilityRole="header" style={s.paciente}>{item.identificacao}</Text>
                  <Text style={s.codigo}>{codigoInternacao(item) ?? CODIGO_INTERNACAO_INDISPONIVEL}</Text>
                </View>
                {!!item.leito && <Text style={s.leito}>Leito {item.leito}</Text>}
              </View>
              <View style={s.status}>
                <EstadoBadge estado={item.avaliacao?.estado_geral} />
                {!!item.checklistPendente?.total && (
                  <Text style={s.pendingBadge}>
                    {item.checklistPendente.total} {item.checklistPendente.total === 1 ? 'item pendente' : 'itens pendentes'}
                    {item.checklistPendente.criticos > 0 ? ` · ${item.checklistPendente.criticos} crítico${item.checklistPendente.criticos === 1 ? '' : 's'}` : ''}
                  </Text>
                )}
              </View>

              <View style={s.cardBottom}>
                <Text style={s.data}>
                  {item.ultima ? `Última passagem: ${formatData(item.ultima.data_hora)}` : 'Nenhuma passagem registrada'}
                  {avaliacaoAnterior ? `\nÚltima avaliação: ${formatData(item.avaliacao.finalizada_em ?? item.avaliacao.data_hora)}` : ''}
                </Text>
                <View style={s.actions}>
                  <TouchableOpacity style={s.cardAction} onPress={() => navigation.navigate('PacienteForm', { setor, paciente: item })}>
                    <Text style={s.edit}>Editar internação</Text>
                  </TouchableOpacity>
                  {item.ativo !== false && (
                    <TouchableOpacity style={s.cardAction} onPress={() => Alert.alert('Encerrar internação', 'Escolha o motivo do encerramento.', [
                      { text: 'Cancelar', style: 'cancel' },
                      { text: 'Dar alta', onPress: () => encerrarAtendimento(item, 'alta') },
                      { text: 'Registrar óbito', style: 'destructive', onPress: () => encerrarAtendimento(item, 'óbito') },
                    ])}>
                      <Text style={s.discharge}>Alta/óbito</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </Pressable>
          );
        }}
      />

      {filtro !== 'desativados' && <TouchableOpacity
        style={[s.fab, { bottom: insets.bottom + space.lg }]}
        onLayout={(event) => setAlturaBotao(event.nativeEvent.layout.height)}
        onPress={() => { Keyboard.dismiss(); navigation.navigate('PacienteForm', { setor }); }}
      >
        <Text style={s.fabText}>+ Nova internação</Text>
      </TouchableOpacity>}
    </View>
    </KeyboardAvoidingView>
  );
}

const criarEstilos = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: space.lg, width: '100%', maxWidth: 720, alignSelf: 'center' },
  topo: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md, marginBottom: space.lg },
  setor: { padding: 20, borderRadius: 23, marginBottom: space.xl, backgroundColor: marca.ameixa, gap: 6, overflow: 'hidden' },
  anel: { position: 'absolute', right: -22, top: -36, width: 132, height: 132, borderRadius: 66, borderWidth: 1, borderColor: '#DDF58C35' },
  setorRotulo: { color: marca.lavanda, fontFamily: fontes.semibold, fontSize: 12, letterSpacing: 1.3, textTransform: 'uppercase' },
  setorNome: { color: marca.sobreAmeixa, fontFamily: fontes.bold, fontSize: 23, letterSpacing: -0.6 },
  secao: { color: colors.text, fontFamily: fontes.bold, fontSize: 21, letterSpacing: -0.5, marginBottom: space.md },
  resumoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg },
  search: { minHeight: 48, fontFamily: fontes.regular, fontSize: 16, backgroundColor: colors.input, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 12, marginBottom: space.md, color: colors.text },
  avisoCodigo: { color: colors.danger, marginBottom: space.md, lineHeight: 20 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg },
  filterChip: { maxWidth: '100%', minHeight: 48, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md, paddingVertical: 8 },
  filterChipSelected: { backgroundColor: colors.soft, borderColor: colors.primary },
  filterText: { color: colors.muted, fontFamily: fontes.semibold, fontSize: 13 },
  filterTextSelected: { color: colors.text },
  resumoChip: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.pill },
  resumoTxt: { flexShrink: 1, fontSize: 12, fontWeight: '700' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 17, marginBottom: space.md, borderLeftWidth: 3, borderWidth: 1, borderColor: colors.border, gap: space.md, ...shadow },
  codigo: { fontSize: 14, color: colors.muted, marginTop: 4 },
  identificacao: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: space.sm },
  dadosPaciente: { flexGrow: 1, flexShrink: 1, flexBasis: '55%' },
  paciente: { fontSize: 18, fontFamily: fontes.bold, letterSpacing: -0.5, color: colors.text },
  leito: { flexShrink: 1, backgroundColor: colors.bed, color: colors.muted, fontSize: 13, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, overflow: 'hidden' },
  status: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  pendingBadge: { color: colors.warning, backgroundColor: colors.warningBg, borderRadius: 8, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 5, fontFamily: fontes.semibold, fontSize: 13 },
  cardBottom: { gap: space.sm },
  data: { color: colors.muted, fontSize: 13 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cardAction: { minHeight: 48, justifyContent: 'center', maxWidth: '100%' },
  edit: { color: colors.primary, fontWeight: '600', fontSize: 13 },
  del: { color: colors.danger, fontWeight: '600', fontSize: 13 },
  discharge: { color: colors.muted, fontWeight: '600', fontSize: 13 },
  empty: { textAlign: 'center', marginTop: 48, color: colors.muted },
  fab: { position: 'absolute', right: space.lg, maxWidth: '90%', backgroundColor: colors.action, paddingHorizontal: space.xl, paddingVertical: 14, borderRadius: radius.pill, ...shadow, shadowOpacity: 0.25 },
  fabText: { color: colors.onAction, fontWeight: '700', fontSize: 15, textAlign: 'center' },
});
