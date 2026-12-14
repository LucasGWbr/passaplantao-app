import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Pressable,
  Alert,
  StyleSheet,
  RefreshControl,
  Keyboard,
  KeyboardAvoidingView,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useHeaderHeight } from '@react-navigation/elements';
import { pacientesApi } from '../services/api';
import CabecalhoApp from '../components/CabecalhoApp';
import NavegacaoInferior from '../components/NavegacaoInferior';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Sun,
  Building2,
  CheckCheck,
  CircleAlert,
  SquarePen,
  CircleDashed,
  Plus,
  Search,
  FileCheck2,
} from 'lucide-react-native';
import { useRegistroAtual } from '../context/RegistroAtualContext';
import { useAuth } from '../context/AuthContext';
import { selecionarContinuidade, idadePaciente, horarioRegistro } from '../utils/continuidade';
import { normalizarFuncaoFormulario } from '../utils/perfilFormulario';
import { useTema } from '../context/TemaContext';
import { fontes, marca } from '../theme.js';
import {
  AVISO_MIGRACAO_INTERNACAO,
  CODIGO_INTERNACAO_INDISPONIVEL,
  codigoInternacao,
  filtrarInternacoes,
} from '../utils/internacao';

export default function PacientesScreen({ route, navigation }) {
  const { colors, estilos: s } = useTema(criarEstilos);
  const { width } = useWindowDimensions();
  const { profissional } = useAuth();
  const { registroId } = useRegistroAtual();
  const { setor } = route.params; // { id, nome }
  const headerHeight = useHeaderHeight();
  const [pacientes, setPacientes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erroConsulta, setErroConsulta] = useState(null);
  const consultaRef = useRef(0);
  const [filtro, setFiltro] = useState('ativos');
  const [busca, setBusca] = useState('');
  const [somentePendentes, setSomentePendentes] = useState(false);

  const load = useCallback(async () => {
    const consulta = ++consultaRef.current;
    setLoading(true);
    try {
      const lista = await pacientesApi.listBySetor(setor.id, filtro);
      if (consulta !== consultaRef.current) return;
      setPacientes(lista);
      setErroConsulta(null);
    } catch (e) {
      if (consulta === consultaRef.current) setErroConsulta(mensagemErro(e));
    } finally {
      if (consulta === consultaRef.current) setLoading(false);
    }
  }, [setor.id, filtro]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const pacientesVisiveis = useMemo(() => filtrarInternacoes(pacientes, busca), [pacientes, busca]);
  const faltaCodigo = pacientes.some((internacao) => !codigoInternacao(internacao));

  const listaFinal = useMemo(
    () =>
      somentePendentes ? pacientesVisiveis.filter((p) => p.checklistPendente?.total > 0) : pacientesVisiveis,
    [pacientesVisiveis, somentePendentes],
  );

  return (
    <KeyboardAvoidingView style={s.container} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <SafeAreaView style={s.container} edges={['top', 'left', 'right']}>
        <FlatList
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustKeyboardInsets={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          data={listaFinal}
          keyExtractor={(i) => i.id}
          contentContainerStyle={[s.list, width < 380 && { paddingHorizontal: 14 }]}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={load}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          }
          ListHeaderComponent={
            <View>
              <CabecalhoApp navigation={navigation} />
              <View style={s.welcome}>
                <View style={{ flex: 1 }}>
                  <Text style={s.eyebrow}>
                    {new Date().toLocaleDateString('pt-BR', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })}
                  </Text>
                  <Text accessibilityRole="header" style={s.saudacao}>
                    Bom plantão,{'\n'}
                    {profissional?.nome?.split(' ')[0] ?? 'equipe'}.
                  </Text>
                </View>
                <View style={s.sol}>
                  <Sun size={24} color={marca.ameixa} />
                </View>
              </View>
              <View style={s.setorCompacto}>
                <Building2 size={17} color={colors.muted} />
                <Text style={s.setorTexto}>{setor.nome}</Text>
              </View>
              <View style={s.secaoRow}>
                <Text accessibilityRole="header" style={s.secao}>
                  Seus pacientes
                </Text>
                <Text style={s.contagem}>{listaFinal.length} internações</Text>
              </View>
              <View style={s.searchRow}>
                <Search size={19} color={colors.muted} />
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
              </View>
              {faltaCodigo && (
                <Text accessibilityRole="alert" style={s.avisoCodigo}>
                  {AVISO_MIGRACAO_INTERNACAO}
                </Text>
              )}
              <View style={s.filters}>
                {[
                  ['ativos', 'Ativas'],
                  ['desativados', 'Alta/óbito'],
                  ['todos', 'Todas'],
                ].map(([value, label]) => (
                  <TouchableOpacity
                    key={value}
                    onPress={() => setFiltro(value)}
                    style={[s.filterChip, filtro === value && s.filterChipSelected]}
                  >
                    <Text style={[s.filterText, filtro === value && s.filterTextSelected]}>{label}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  onPress={() => setSomentePendentes((value) => !value)}
                  style={[s.filterChip, somentePendentes && s.filterChipSelected]}
                >
                  <Text style={[s.filterText, somentePendentes && s.filterTextSelected]}>A receber</Text>
                </TouchableOpacity>
              </View>
            </View>
          }
          ListEmptyComponent={
            !loading && (
              <Text style={s.empty}>
                {somentePendentes
                  ? 'Nenhuma internação com checklist pendente.'
                  : busca
                    ? 'Nenhuma internação encontrada.'
                    : 'Nenhuma internação neste filtro.'}
              </Text>
            )
          }
          ListFooterComponent={
            filtro !== 'desativados' && (
              <TouchableOpacity
                accessibilityRole="button"
                style={s.adicionar}
                onPress={() => {
                  Keyboard.dismiss();
                  navigation.navigate('PacienteForm', { setor });
                }}
              >
                <Plus size={17} color={colors.muted} />
                <Text style={s.setorTexto}>Nova internação</Text>
              </TouchableOpacity>
            )
          }
          renderItem={({ item }) => {
            const { atual, anterior } = selecionarContinuidade(
              item.registros ?? [],
              profissional?.id,
              normalizarFuncaoFormulario(profissional?.funcao),
              registroId(item.id, profissional?.id),
            );
            const pendentes =
              anterior?.id === item.ultima?.id
                ? (item.checklistAnterior?.total ?? 0)
                : (item.pendenciasPorPassagem?.[anterior?.id]?.total ?? 0);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Abrir ${item.identificacao}`}
                style={({ pressed }) => [s.card, width < 380 && { padding: 15 }, pressed && { opacity: 0.85 }]}
                onPress={() => navigation.navigate('PacienteDetalhes', { paciente: item, setor })}
              >
                <View style={s.identificacao}>
                  <View style={s.dadosPaciente}>
                    <Text accessibilityRole="header" style={s.paciente}>
                      {item.identificacao}
                    </Text>
                    <Text style={s.codigo}>
                      {codigoInternacao(item) ?? CODIGO_INTERNACAO_INDISPONIVEL}
                      {idadePaciente(item.data_nascimento) != null
                        ? ` · ${idadePaciente(item.data_nascimento)} anos`
                        : ''}
                    </Text>
                  </View>
                  {!!item.leito && <Text style={s.leito}>{item.leito}</Text>}
                </View>
                <View style={s.fluxo}>
                  <View style={s.coluna}>
                    <Text style={s.fluxoRotulo}>
                      ANTERIOR
                      {anterior ? ` · ${horarioRegistro(anterior.finalizada_em ?? anterior.data_hora)}` : ''}
                    </Text>
                    <View style={s.valorRow}>
                      {pendentes ? (
                        <CircleAlert size={14} color={colors.warning} />
                      ) : (
                        <CheckCheck size={14} color={colors.success} />
                      )}
                      <Text style={[s.fluxoValor, { color: pendentes ? colors.warning : colors.success }]}>
                        {anterior
                          ? pendentes
                            ? `${pendentes} ${pendentes === 1 ? 'item a receber' : 'itens a receber'}`
                            : 'Recebida'
                          : 'Sem passagem'}
                      </Text>
                    </View>
                  </View>
                  <View style={[s.coluna, s.colunaAtual]}>
                    <Text style={s.fluxoRotulo}>PLANTÃO ATUAL</Text>
                    <View style={s.valorRow}>
                      {atual ? (
                        atual.rascunho ? (
                          <SquarePen size={14} color={colors.text} />
                        ) : (
                          <FileCheck2 size={14} color={colors.text} />
                        )
                      ) : (
                        <CircleDashed size={14} color={colors.text} />
                      )}
                      <Text style={s.fluxoValor}>
                        {atual ? (atual.rascunho ? 'Em preenchimento' : 'Finalizada') : 'Não iniciada'}
                      </Text>
                    </View>
                  </View>
                </View>
                {item.checklistPendente?.total > pendentes && (
                  <Text style={s.pendenciaAntiga}>
                    {item.checklistPendente.total - pendentes} cuidados de registros anteriores a receber
                  </Text>
                )}
              </Pressable>
            );
          }}
        />

        <NavegacaoInferior navigation={navigation} ativo="Pacientes" setor={setor} />
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const criarEstilos = (c) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    list: { paddingHorizontal: 20, paddingBottom: 22, width: '100%', maxWidth: 720, alignSelf: 'center' },
    welcome: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 15, marginBottom: 23 },
    eyebrow: {
      color: c.muted,
      fontSize: 11,
      letterSpacing: 1.5,
      textTransform: 'uppercase',
      fontFamily: fontes.semibold,
      lineHeight: 17,
    },
    saudacao: {
      color: c.text,
      fontSize: 30,
      lineHeight: 35,
      fontFamily: fontes.semibold,
      letterSpacing: -1,
      marginTop: 6,
    },
    sol: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: c.action,
      alignItems: 'center',
      justifyContent: 'center',
    },
    setorCompacto: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 20 },
    setorTexto: { color: c.muted, fontSize: 13, lineHeight: 26, fontFamily: fontes.regular, flexShrink: 1 },
    secaoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    secao: { color: c.text, fontSize: 15, lineHeight: 24, fontFamily: fontes.semibold },
    contagem: { color: c.muted, fontSize: 12 },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 13,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.input,
      borderRadius: 13,
      marginVertical: 13,
    },
    search: {
      flex: 1,
      minWidth: 0,
      minHeight: 47,
      paddingVertical: 12,
      color: c.text,
      fontSize: 15,
      lineHeight: 26,
      fontFamily: fontes.regular,
    },
    avisoCodigo: { color: c.danger, marginBottom: 12, lineHeight: 20 },
    filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 18 },
    filterChip: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 22,
      paddingVertical: 8,
      paddingHorizontal: 12,
      minHeight: 39,
      justifyContent: 'center',
    },
    filterChipSelected: { backgroundColor: c.soft, borderColor: c.soft },
    filterText: { color: c.muted, fontSize: 12, lineHeight: 26, fontFamily: fontes.regular },
    filterTextSelected: { color: c.text },
    card: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 21,
      padding: 18,
      marginBottom: 12,
    },
    identificacao: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
    dadosPaciente: { flex: 1, minWidth: 0 },
    paciente: {
      color: c.text,
      fontSize: 18,
      fontFamily: fontes.semibold,
      letterSpacing: -0.5,
      lineHeight: 25,
    },
    codigo: { color: c.muted, fontSize: 12, lineHeight: 26, marginTop: 4 },
    leito: {
      color: c.muted,
      fontSize: 13,
      lineHeight: 26,
      fontFamily: fontes.semibold,
      backgroundColor: c.soft,
      borderRadius: 8,
      paddingVertical: 6,
      paddingHorizontal: 9,
      overflow: 'hidden',
      flexShrink: 1,
    },
    fluxo: {
      flexDirection: 'row',
      gap: 12,
      marginTop: 17,
      paddingTop: 13,
      borderTopWidth: 1,
      borderColor: c.border,
    },
    coluna: { flex: 1, minWidth: 0 },
    colunaAtual: { borderLeftWidth: 1, borderColor: c.border, paddingLeft: 14 },
    fluxoRotulo: { color: c.muted, fontSize: 11, letterSpacing: 1, marginBottom: 5, lineHeight: 26 },
    valorRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    fluxoValor: { color: c.text, fontFamily: fontes.semibold, fontSize: 12, lineHeight: 18, flexShrink: 1 },
    pendenciaAntiga: { color: c.warning, fontSize: 12, lineHeight: 18, marginTop: 10 },
    adicionar: {
      minHeight: 45,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: c.border,
      borderRadius: 13,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
      marginTop: 16,
    },
    empty: { color: c.muted, textAlign: 'center', marginVertical: 24 },
  });
