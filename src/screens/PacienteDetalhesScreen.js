import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  StyleSheet,
  RefreshControl,
  LayoutAnimation,
  Platform,
  UIManager,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { passagensApi, checklistApi, pacientesApi, getMeuProfissionalId } from '../services/api';
import { gerarRelatorioPaciente } from '../services/relatorios';
import PassagemCard, { AvisoCuidado, CuidadosLista } from '../components/PassagemCard';
import CabecalhoApp from '../components/CabecalhoApp';
import NavegacaoInferior from '../components/NavegacaoInferior';
import {
  ChevronLeft,
  ChevronDown,
  ArrowDown,
  History,
  Ellipsis,
  SquarePen,
  Plus,
  FileDown,
  FileCheck2,
} from 'lucide-react-native';
import { useRegistroAtual } from '../context/RegistroAtualContext';
import { useAuth } from '../context/AuthContext';
import { normalizarFuncaoFormulario } from '../utils/perfilFormulario';
import { selecionarContinuidade, criticosAnteriores, idadePaciente } from '../utils/continuidade';
import { useTema } from '../context/TemaContext';
import { formatData } from '../theme.js';
import {
  AVISO_MIGRACAO_INTERNACAO,
  CODIGO_INTERNACAO_INDISPONIVEL,
  codigoInternacao,
  dadosPessoaisParaInternacao,
} from '../utils/internacao';
import { avaliacaoMaisRecente } from '../utils/perfilFormulario';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function PacienteDetalhesScreen({ route, navigation }) {
  const { colors, estilos: s, movimentoReduzido } = useTema(criarEstilos);
  const { paciente } = route.params;
  const codigo = codigoInternacao(paciente);
  const { profissional } = useAuth();
  const { registroId } = useRegistroAtual();
  const { width } = useWindowDimensions();
  const setor = route.params.setor ?? { id: paciente.setor_id, nome: paciente.setor?.nome ?? 'Pacientes' };
  const [historicoAberto, setHistoricoAberto] = useState(false);
  const [atualAberto, setAtualAberto] = useState(false);
  const [erroCarga, setErroCarga] = useState('');
  const [encerrada, setEncerrada] = useState(paciente.ativo === false);
  const [confirmando, setConfirmando] = useState(false);
  const [passagens, setPassagens] = useState([]);
  const [loading, setLoading] = useState(false);
  const [abertos, setAbertos] = useState({}); // { [passagemId]: true } só para o histórico
  const [itensChecklist, setItensChecklist] = useState([]);
  const [meuProfissionalId, setMeuProfissionalId] = useState(null);
  const [gerandoRelatorio, setGerandoRelatorio] = useState(false);
  const [erroRelatorio, setErroRelatorio] = useState('');
  const exportacaoAtual = useRef(null);
  useEffect(() => {
    setEncerrada(paciente.ativo === false);
    setHistoricoAberto(false);
    setAtualAberto(false);
  }, [paciente.id, paciente.ativo]);
  const load = useCallback(async () => {
    setLoading(true);
    setErroCarga('');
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
      setErroCarga(e.message);
      Alert.alert('Erro', e.message);
    } finally {
      if (consulta === consultaRef.current) setLoading(false);
    }
  }, [paciente.id]);

  useFocusEffect(
    useCallback(() => {
      load();
      return () => exportacaoAtual.current?.abort();
    }, [load]),
  );

  const gerarRelatorio = async () => {
    if (exportacaoAtual.current) return;
    const controller = new AbortController();
    exportacaoAtual.current = controller;
    setErroRelatorio('');
    setGerandoRelatorio(true);
    try {
      await gerarRelatorioPaciente(paciente.id, { signal: controller.signal });
    } catch (erro) {
      if (!controller.signal.aborted) setErroRelatorio(erro.message || 'Não foi possível gerar o relatório.');
    } finally {
      exportacaoAtual.current = null;
      setGerandoRelatorio(false);
    }
  };

  const toggleAberto = (id) => {
    if (!movimentoReduzido) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAbertos((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const confirmarItem = async (item) => {
    if (confirmando) return;
    setConfirmando(true);
    try {
      await checklistApi.confirm(item.id);
      await load();
    } catch (e) {
      Alert.alert('Erro ao confirmar item', e.message);
    } finally {
      setConfirmando(false);
    }
  };

  const editarPassagem = (passagem) => navigation.navigate('NovaPassagem', { paciente, passagem });
  const excluirPassagem = (passagem) =>
    Alert.alert(
      'Arquivar rascunho',
      'O registro deixará de aparecer na consulta, mas todo o histórico será preservado. Confirma?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Arquivar',
          style: 'destructive',
          onPress: async () => {
            try {
              await passagensApi.remove(passagem.id);
              await load();
            } catch (e) {
              Alert.alert('Erro ao excluir passagem', e.message);
            }
          },
        },
      ],
    );

  const {
    anterior: ultima,
    atual,
    historico,
  } = selecionarContinuidade(
    passagens,
    meuProfissionalId,
    normalizarFuncaoFormulario(profissional?.funcao),
    registroId(paciente.id, meuProfissionalId),
  );
  const avaliacao = avaliacaoMaisRecente(passagens);
  const criticos = criticosAnteriores(itensChecklist, passagens);
  const criticosAntigos = criticos.filter(
    (c) => String(c.passagem_id) !== String(ultima?.id) && String(c.passagem_id) !== String(atual?.id),
  );
  // O trigger existente bloqueia INSERT; continuar um rascunho não cria passagem.
  const bloqueado = loading || !!erroCarga || meuProfissionalId == null || (!atual && criticos.length > 0);
  const encerrar = (motivo) =>
    Alert.alert(
      motivo === 'óbito' ? 'Registrar óbito' : 'Dar alta',
      `Confirmar ${motivo} na internação ${codigo ?? 'selecionada'} de ${paciente.identificacao}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Confirmar',
          style: 'destructive',
          onPress: async () => {
            try {
              await pacientesApi.desativar(paciente.id);
              setEncerrada(true);
              await load();
            } catch (e) {
              Alert.alert('Erro', e.message);
            }
          },
        },
      ],
    );
  const dadosInternacao = () =>
    Alert.alert(
      'Dados da internação',
      `${paciente.identificacao} · ${codigo ?? CODIGO_INTERNACAO_INDISPONIVEL}`,
      [
        { text: 'Fechar', style: 'cancel' },
        {
          text: 'Editar internação',
          onPress: () =>
            navigation.navigate('PacienteForm', { setor, paciente: { ...paciente, ativo: !encerrada } }),
        },
        ...(!encerrada
          ? [
              { text: 'Dar alta', onPress: () => encerrar('alta') },
              { text: 'Registrar óbito', style: 'destructive', onPress: () => encerrar('óbito') },
            ]
          : []),
      ],
    );
  const cardProps = (item) => ({
    item,
    cuidados: itensChecklist.filter((check) => String(check.passagem_id) === String(item.id)),
    profissionalId: meuProfissionalId,
    onConfirmar: confirmarItem,
    onEdit:
      item.rascunho === true && !encerrada && String(item.profissional_id) === String(meuProfissionalId)
        ? editarPassagem
        : null,
    onDelete:
      item.rascunho === true &&
      meuProfissionalId != null &&
      String(item.profissional_id) === String(meuProfissionalId) &&
      !itensChecklist.some((check) => String(check.passagem_id) === String(item.id))
        ? excluirPassagem
        : null,
  });
  const propsUltima = ultima ? cardProps(ultima) : null;

  const Header = () => (
    <View>
      <CabecalhoApp navigation={navigation} />
      <View style={s.backline}>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => navigation.navigate('Pacientes', { setor })}
          style={s.voltar}
        >
          <ChevronLeft size={17} color={colors.muted} />
          <Text style={s.meta}>{setor.nome}</Text>
        </TouchableOpacity>
        {!!paciente.leito && <Text style={s.leitoTag}>Leito {paciente.leito}</Text>}
      </View>
      <View style={s.contexto}>
        <Text accessibilityRole="header" style={[s.paciente, width < 380 && { fontSize: 26 }]}>
          {paciente.identificacao}
        </Text>
        <View style={s.metaRow}>
          <Text style={s.meta}>
            {idadePaciente(paciente.data_nascimento) != null
              ? `${idadePaciente(paciente.data_nascimento)} anos · `
              : ''}
            {codigo ?? CODIGO_INTERNACAO_INDISPONIVEL}
          </Text>
          <TouchableOpacity accessibilityRole="button" onPress={dadosInternacao} style={s.voltar}>
            <Ellipsis size={15} color={colors.muted} />
            <Text style={s.meta}>Internação</Text>
          </TouchableOpacity>
        </View>
        {encerrada && <Text style={s.meta}>Internação encerrada</Text>}
        {!codigo && (
          <Text accessibilityRole="alert" style={s.erro}>
            {AVISO_MIGRACAO_INTERNACAO}
          </Text>
        )}
      </View>
      {!!erroCarga && (
        <TouchableOpacity onPress={load}>
          <Text accessibilityRole="alert" style={s.erro}>
            {erroCarga} · Toque para tentar novamente.
          </Text>
        </TouchableOpacity>
      )}
      <View style={s.secaoRow}>
        <Text accessibilityRole="header" style={s.secao}>
          Continuidade do cuidado
        </Text>
        <Text style={s.meta}>
          {new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
        </Text>
      </View>
      {propsUltima ? (
        <PassagemCard {...propsUltima} destaque mostrarAviso={false} avaliacao={avaliacao} />
      ) : (
        !loading && (
          <Text style={s.empty}>
            Nenhuma passagem finalizada. Os rascunhos podem ser continuados durante o plantão.
          </Text>
        )
      )}
      {!!criticosAntigos.length && (
        <View style={s.antigos}>
          <AvisoCuidado cuidados={criticosAntigos} />
          {[...new Set(criticosAntigos.map((c) => c.passagem_id))].map((id) => (
            <View key={id}>
              <Text style={s.meta}>
                Origem: passagem de{' '}
                {formatData(passagens.find((p) => String(p.id) === String(id))?.data_hora)}
              </Text>
              <CuidadosLista
                cuidados={criticosAntigos.filter((c) => c.passagem_id === id)}
                profissionalId={meuProfissionalId}
                onConfirmar={confirmarItem}
              />
            </View>
          ))}
        </View>
      )}
      <View style={s.handoff}>
        <ArrowDown size={14} color={colors.muted} />
        <Text style={s.handoffTexto}>CONTINUIDADE DO CUIDADO</Text>
      </View>
      {!encerrada && (
        <View style={[s.atual, width < 380 && { padding: 16 }]}>
          <View style={s.atualTopo}>
            <Text accessibilityRole="header" style={s.atualTitulo}>
              Seu plantão atual
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={atual?.rascunho ? 'Consultar detalhes do rascunho' : undefined}
              disabled={!atual?.rascunho}
              onPress={() => setAtualAberto((v) => !v)}
              style={s.statusPill}
            >
              <Text style={s.status}>
                {atual ? (atual.rascunho ? 'Em preenchimento' : 'Finalizada') : 'Não iniciada'}
              </Text>
              {atual?.rascunho && <ChevronDown size={12} color={colors.success} />}
            </TouchableOpacity>
          </View>
          <Text style={s.byline}>
            {profissional?.nome ?? 'Seu registro'}
            {atual
              ? ` · ${atual.rascunho ? 'Salvo' : 'Finalizado'} em ${formatData(atual.finalizada_em ?? atual.data_hora)}`
              : ''}
          </Text>
          <Text style={s.preview}>
            {atual?.observacao || 'Registre as observações e os cuidados deste turno.'}
          </Text>
          {bloqueado && (
            <Text accessibilityRole="alert" style={s.motivo}>
              {erroCarga
                ? 'Atualize os dados para continuar.'
                : loading || meuProfissionalId == null
                  ? 'Verificando os registros…'
                  : 'Confirme todos os cuidados críticos anteriores para iniciar.'}
            </Text>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: bloqueado }}
            disabled={bloqueado}
            style={[s.primario, bloqueado && { backgroundColor: colors.soft }]}
            onPress={() => {
              if (atual && !atual.rascunho) setAtualAberto((v) => !v);
              else navigation.navigate('NovaPassagem', { paciente, passagem: atual ?? undefined });
            }}
          >
            {atual ? (
              atual.rascunho ? (
                <SquarePen size={17} color={bloqueado ? colors.muted : colors.onAction} />
              ) : (
                <FileCheck2 size={17} color={colors.onAction} />
              )
            ) : (
              <Plus size={17} color={bloqueado ? colors.muted : colors.onAction} />
            )}
            <Text style={[s.primarioTexto, bloqueado && { color: colors.muted }]}>
              {atual
                ? atual.rascunho
                  ? 'Continuar registro'
                  : 'Consultar registro finalizado'
                : 'Iniciar passagem'}
            </Text>
          </TouchableOpacity>
          {atual && atualAberto && <PassagemCard {...cardProps(atual)} />}
          {atual && !atual.rascunho && (
            <TouchableOpacity
              style={s.consultar}
              disabled={criticos.length > 0}
              onPress={() => {
                navigation.navigate('NovaPassagem', { paciente });
              }}
            >
              <Text style={s.meta}>
                {criticos.length
                  ? 'Confirme os cuidados críticos para iniciar outro registro.'
                  : 'Iniciar outra passagem'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      {encerrada && (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() =>
            navigation.navigate('PacienteForm', {
              setor: { id: paciente.setor_id },
              identificacaoInicial: paciente.identificacao,
              dadosPessoaisIniciais: dadosPessoaisParaInternacao(paciente),
            })
          }
          style={s.primario}
        >
          <Text style={s.primarioTexto}>Nova internação deste paciente</Text>
        </TouchableOpacity>
      )}
      <View style={s.historico}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ expanded: historicoAberto }}
          onPress={() => {
            if (!movimentoReduzido) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            setHistoricoAberto((v) => !v);
          }}
          style={s.historicoToggle}
        >
          <History size={17} color={colors.muted} />
          <Text style={[s.meta, { flex: 1 }]}>Histórico da internação</Text>
          <Text style={s.contagem}>{historico.length}</Text>
          <ChevronDown
            size={16}
            color={colors.muted}
            style={historicoAberto && { transform: [{ rotate: '180deg' }] }}
          />
        </TouchableOpacity>
        {historicoAberto && (
          <>
            {historico.map((item) => (
              <PassagemCard
                key={item.id}
                {...cardProps(item)}
                expandido={!!abertos[item.id]}
                onToggle={() => toggleAberto(item.id)}
              />
            ))}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: gerandoRelatorio, busy: gerandoRelatorio }}
              disabled={gerandoRelatorio}
              onPress={gerarRelatorio}
              style={s.relatorio}
            >
              {gerandoRelatorio ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <FileDown size={17} color={colors.primary} />
              )}
              <Text style={s.relatorioTexto}>
                {gerandoRelatorio ? 'Gerando relatório…' : 'Relatório da internação · PDF'}
              </Text>
            </TouchableOpacity>
            {!!erroRelatorio && (
              <Text accessibilityRole="alert" style={s.erro}>
                {erroRelatorio}
              </Text>
            )}
          </>
        )}
      </View>
    </View>
  );
  return (
    <SafeAreaView style={s.container} edges={['top', 'left', 'right']}>
      <FlatList
        data={[]}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[s.list, width < 380 && { paddingHorizontal: 14 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.primary} />}
        ListHeaderComponent={Header}
        renderItem={() => null}
      />
      <NavegacaoInferior navigation={navigation} ativo="Pacientes" setor={setor} />
    </SafeAreaView>
  );
}
const criarEstilos = (c) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    list: { paddingHorizontal: 20, paddingBottom: 22, width: '100%', maxWidth: 720, alignSelf: 'center' },
    backline: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10 },
    voltar: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 38, flexShrink: 1 },
    leitoTag: {
      marginLeft: 'auto',
      color: c.muted,
      backgroundColor: c.soft,
      fontSize: 13,
      paddingVertical: 6,
      paddingHorizontal: 9,
      borderRadius: 8,
      overflow: 'hidden',
    },
    contexto: { marginBottom: 22 },
    paciente: {
      fontFamily: 'Inter_600SemiBold',
      fontSize: 29,
      lineHeight: 35,
      letterSpacing: -1,
      color: c.text,
      marginBottom: 7,
    },
    metaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    meta: { color: c.muted, fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 20, flexShrink: 1 },
    secaoRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
      marginBottom: 10,
    },
    secao: {
      color: c.text,
      fontFamily: 'Inter_600SemiBold',
      fontSize: 15,
      lineHeight: 24,
      letterSpacing: -0.2,
    },
    handoff: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 29, gap: 8 },
    handoffTexto: { fontSize: 11, letterSpacing: 0.7, color: c.muted },
    atual: {
      paddingVertical: 18,
      paddingHorizontal: 19,
      borderRadius: 21,
      borderWidth: 1,
      borderColor: c.currentLine,
      backgroundColor: c.current,
    },
    atualTopo: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    atualTitulo: {
      color: c.text,
      fontFamily: 'Inter_600SemiBold',
      fontSize: 18,
      lineHeight: 28,
      letterSpacing: -0.4,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: c.surface,
      paddingHorizontal: 7,
      paddingVertical: 5,
      borderRadius: 7,
    },
    status: { color: c.success, fontFamily: 'Inter_600SemiBold', fontSize: 11, lineHeight: 26 },
    byline: { color: c.muted, fontSize: 12, lineHeight: 18, marginTop: 6, marginBottom: 12 },
    preview: { color: c.text, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 23 },
    primario: {
      backgroundColor: c.action,
      borderRadius: 12,
      paddingVertical: 13,
      paddingHorizontal: 16,
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginTop: 15,
    },
    primarioTexto: {
      color: c.onAction,
      fontFamily: 'Inter_600SemiBold',
      fontSize: 14,
      lineHeight: 26,
      textAlign: 'center',
      flexShrink: 1,
    },
    motivo: { color: c.warning, fontSize: 12, lineHeight: 19, marginTop: 11 },
    consultar: { minHeight: 36, justifyContent: 'center', alignItems: 'center', marginTop: 8 },
    antigos: { marginTop: 12, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 },
    historico: { marginTop: 22, borderTopWidth: 1, borderColor: c.border },
    historicoToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 48,
      paddingTop: 17,
      paddingBottom: 10,
    },
    contagem: {
      fontSize: 11,
      color: c.muted,
      backgroundColor: c.soft,
      padding: 5,
      borderRadius: 6,
      overflow: 'hidden',
    },
    relatorio: {
      flexDirection: 'row',
      gap: 8,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 46,
      padding: 11,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      borderRadius: 12,
      marginTop: 9,
    },
    relatorioTexto: { color: c.primary, fontSize: 13, flexShrink: 1 },
    erro: { color: c.danger, fontSize: 13, lineHeight: 21, marginVertical: 8 },
    empty: { color: c.muted, fontSize: 14, lineHeight: 22, paddingVertical: 22 },
  });
