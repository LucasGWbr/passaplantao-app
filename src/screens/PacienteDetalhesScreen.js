import React, { useCallback, useRef, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, Alert, ActivityIndicator, StyleSheet, RefreshControl, LayoutAnimation, Platform, UIManager } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { passagensApi, checklistApi, getMeuProfissionalId } from '../services/api';
import { gerarRelatorioPaciente } from '../services/relatorios';
import PassagemCard from '../components/PassagemCard';
import EstadoBadge from '../components/EstadoBadge';
import { colors, space, radius, shadow, formatData } from '../theme.js';
import { AVISO_MIGRACAO_INTERNACAO, CODIGO_INTERNACAO_INDISPONIVEL, codigoInternacao, dadosPessoaisParaInternacao } from '../utils/internacao';
import { avaliacaoMaisRecente } from '../utils/perfilFormulario';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function PacienteDetalhesScreen({ route, navigation }) {
  const { paciente } = route.params;
  const codigo = codigoInternacao(paciente);
  const insets = useSafeAreaInsets();
  const [passagens, setPassagens] = useState([]);
  const [alturaBotao, setAlturaBotao] = useState(56);
  const [loading, setLoading] = useState(false);
  const [abertos, setAbertos] = useState({}); // { [passagemId]: true } só para o histórico
  const [itensChecklist, setItensChecklist] = useState([]);
  const [meuProfissionalId, setMeuProfissionalId] = useState(null);
  const [gerandoRelatorio, setGerandoRelatorio] = useState(false);
  const [erroRelatorio, setErroRelatorio] = useState('');
  const exportacaoAtual = useRef(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [lista, checklist] = await Promise.all([
        passagensApi.listByPaciente(paciente.id),
        checklistApi.listByPaciente(paciente.id),
      ]);
      const profissionalId = await getMeuProfissionalId();
      setPassagens(lista);
      setItensChecklist(checklist);
      setMeuProfissionalId(profissionalId);
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
    }
  }, [paciente.id]);

  useFocusEffect(useCallback(() => {
    load();
    return () => exportacaoAtual.current?.abort();
  }, [load]));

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
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAbertos((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const confirmarItem = async (item) => {
    try {
      await checklistApi.confirm(item.id);
      await load();
    } catch (e) { Alert.alert('Erro ao confirmar item', e.message); }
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
  const avaliacao = avaliacaoMaisRecente(finalizadas);
  const avaliacaoAnterior = avaliacao && String(avaliacao.id) !== String(ultima?.id);
  const historico = finalizadas.slice(1);

  const cardProps = (item) => ({
    item,
    cuidados: itensChecklist.filter((check) => String(check.passagem_id) === String(item.id)),
    profissionalId: meuProfissionalId,
    onConfirmar: confirmarItem,
    onEdit: item.rascunho === true && paciente.ativo !== false && String(item.profissional_id) === String(meuProfissionalId) ? editarPassagem : null,
    onDelete: item.rascunho === true && String(item.profissional_id) === String(meuProfissionalId) && !itensChecklist.some((check) => String(check.passagem_id) === String(item.id)) ? excluirPassagem : null,
  });

  const Header = () => (
    <View>
      <View style={s.pacienteCard}>
        <View>
          <Text accessibilityRole="header" style={s.paciente}>{paciente.identificacao}</Text>
          <Text style={s.codigo}>{codigo ?? CODIGO_INTERNACAO_INDISPONIVEL}</Text>
          {!!paciente.leito && <Text style={s.leito}>Leito {paciente.leito}</Text>}
          {avaliacaoAnterior && <Text style={s.leito}>Última avaliação {formatData(avaliacao.finalizada_em ?? avaliacao.data_hora)}</Text>}
          {paciente.ativo === false && <Text style={s.leito}>Internação encerrada</Text>}
          {!codigo && <Text accessibilityRole="alert" style={s.relatorioErro}>{AVISO_MIGRACAO_INTERNACAO}</Text>}
        </View>
        <EstadoBadge estado={avaliacao?.estado_geral} />
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled: gerandoRelatorio, busy: gerandoRelatorio }}
        disabled={gerandoRelatorio}
        onPress={gerarRelatorio}
        style={[s.relatorioBotao, gerandoRelatorio && s.relatorioOcupado]}
      >
        {gerandoRelatorio && <ActivityIndicator size="small" color={colors.primary} />}
        <Text style={s.relatorioTexto}>{gerandoRelatorio ? 'Gerando relatório…' : 'Gerar relatório PDF'}</Text>
      </TouchableOpacity>
      {!!erroRelatorio && <Text accessibilityRole="alert" style={s.relatorioErro}>{erroRelatorio}</Text>}
      {paciente.ativo === false && (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => navigation.navigate('PacienteForm', {
            setor: { id: paciente.setor_id },
            identificacaoInicial: paciente.identificacao,
            dadosPessoaisIniciais: dadosPessoaisParaInternacao(paciente),
          })}
          style={s.relatorioBotao}
        >
          <Text style={s.relatorioTexto}>Nova internação deste paciente</Text>
        </TouchableOpacity>
      )}

      {rascunhos.length > 0 && <Text style={s.secao}>Em preenchimento ({rascunhos.length})</Text>}
      {rascunhos.map((item) => <PassagemCard key={item.id} {...cardProps(item)} expandido={!!abertos[item.id]} onToggle={() => toggleAberto(item.id)} />)}
      <Text style={s.secao}>Última passagem finalizada</Text>
      {ultima ? (
        <PassagemCard {...cardProps(ultima)} destaque />
      ) : (
        !loading && <Text style={s.empty}>Nenhuma passagem finalizada. Os rascunhos podem ser continuados durante o plantão.</Text>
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
        style={[s.fab, { bottom: insets.bottom + space.lg }]}
        onLayout={(event) => setAlturaBotao(event.nativeEvent.layout.height)}
        accessibilityRole="button"
        onPress={() => { const rascunho = passagens.find((p) => p.rascunho && String(p.profissional_id) === String(meuProfissionalId)); navigation.navigate('NovaPassagem', { paciente, passagem: rascunho }); }}
      >
        <Text style={s.fabText}>{passagens.some((p) => p.rascunho && String(p.profissional_id) === String(meuProfissionalId)) ? 'Continuar rascunho' : '+ Nova passagem'}</Text>
      </TouchableOpacity>}


    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: space.lg, width: '100%', maxWidth: 720, alignSelf: 'center' },
  pacienteCard: { gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, marginBottom: space.xl, borderWidth: 1, borderColor: colors.border, ...shadow },
  codigo: { fontSize: 14, fontFamily: 'Inter_400Regular', color: colors.muted, marginTop: 4 },
  paciente: { fontSize: 22, fontFamily: 'Inter_700Bold', color: colors.text },
  leito: { color: colors.muted, marginTop: 2 },
  relatorioBotao: { maxWidth: '100%', alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, paddingHorizontal: space.lg, paddingVertical: space.sm, marginBottom: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.surface },
  relatorioOcupado: { opacity: 0.7 },
  relatorioTexto: { flexShrink: 1, fontFamily: 'Inter_600SemiBold', fontSize: 15, color: colors.primary },
  relatorioErro: { color: '#991B1B', marginBottom: space.md, lineHeight: 21 },
  secao: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 26, color: colors.primary, marginBottom: space.sm, marginTop: space.xs },
  empty: { textAlign: 'center', marginVertical: space.xl, color: colors.muted },
  fab: { position: 'absolute', right: space.lg, maxWidth: '90%', backgroundColor: colors.primary, paddingHorizontal: space.xl, paddingVertical: 14, borderRadius: radius.pill, ...shadow, shadowOpacity: 0.25 },
  fabText: { color: '#fff', fontFamily: 'Inter_700Bold', fontSize: 15, textAlign: 'center' },
});
