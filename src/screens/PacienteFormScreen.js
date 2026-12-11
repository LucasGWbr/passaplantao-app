import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Alert, StyleSheet, ActivityIndicator, Modal, FlatList, Keyboard } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import FormScrollView from '../components/FormScrollView';
import { pacientesApi, leitosApi } from '../services/api';
import { useTema } from '../context/TemaContext';
import { space, radius, shadow } from '../theme.js';
import { AVISO_MIGRACAO_INTERNACAO, CODIGO_INTERNACAO_INDISPONIVEL, codigoInternacao, dadosPessoaisParaInternacao } from '../utils/internacao';

export default function PacienteFormScreen({ route, navigation }) {
  const { colors, estilos: s, movimentoReduzido } = useTema(criarEstilos);
  const { setor, paciente, identificacaoInicial, dadosPessoaisIniciais } = route.params;
  const editando = !!paciente;
  const readmissao = !editando && !!identificacaoInicial;
  const dadosPessoais = readmissao ? dadosPessoaisParaInternacao(dadosPessoaisIniciais) : {};
  const camposReaproveitados = [
    dadosPessoais.cpf && 'CPF', dadosPessoais.data_nascimento && 'data de nascimento',
    dadosPessoais.nome_mae && 'nome da mãe', dadosPessoais.genero && 'gênero',
  ].filter(Boolean);
  const codigo = codigoInternacao(paciente);
  const [identificacao, setIdentificacao] = useState(paciente?.identificacao ?? identificacaoInicial ?? '');
  const [leitos, setLeitos] = useState([]);
  const [leitoId, setLeitoId] = useState(paciente?.leito_id ?? null);
  const [modalLeitos, setModalLeitos] = useState(false);
  const [loadingLeitos, setLoadingLeitos] = useState(true);
  const [saving, setSaving] = useState(false);
  const salvando = useRef(false);

  useEffect(() => {
    navigation.setOptions({ title: editando ? 'Editar internação' : 'Nova internação' });
  }, [editando, navigation]);

  useEffect(() => {
    let ativo = true;
    leitosApi.listLivresBySetor(setor.id, paciente?.id ?? null)
      .then((lista) => { if (ativo) setLeitos(lista); })
      .catch((e) => Alert.alert('Erro ao carregar leitos', e.message))
      .finally(() => { if (ativo) setLoadingLeitos(false); });
    return () => { ativo = false; };
  }, [setor.id, paciente?.id]);

  const salvar = async () => {
    if (salvando.current) return;
    if (!identificacao.trim()) return Alert.alert('Atenção', 'Informe a identificação do paciente.');
    if (!leitoId) return Alert.alert('Atenção', 'Escolha um leito livre para esta internação.');
    salvando.current = true;
    setSaving(true);
    try {
      const payload = { identificacao: identificacao.trim(), leito_id: leitoId };
      if (editando) {
        await pacientesApi.update(paciente.id, payload);
        navigation.goBack();
      } else {
        const internacao = await pacientesApi.create({ ...dadosPessoais, ...payload, setor_id: setor.id });
        navigation.replace('PacienteDetalhes', { paciente: internacao });
      }
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      salvando.current = false;
      setSaving(false);
    }
  };

  return (
    <FormScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={s.container}>
      <View style={s.card}>
        <Text style={s.label}>ID de internação</Text>
        {editando ? (
          <>
            <Text style={s.codigo}>{codigo ?? CODIGO_INTERNACAO_INDISPONIVEL}</Text>
            {!codigo && <Text accessibilityRole="alert" style={s.helper}>{AVISO_MIGRACAO_INTERNACAO}</Text>}
          </>
        ) : <Text style={s.helper}>Gerado automaticamente ao salvar.</Text>}
        <Text style={[s.label, { marginTop: space.md }]}>Nome ou identificação do paciente</Text>
        {readmissao ? <Text style={s.codigo}>{identificacao}</Text> : (
          <TextInput style={s.input} value={identificacao} onChangeText={setIdentificacao} placeholder="Ex.: iniciais do paciente" placeholderTextColor={colors.placeholder} />
        )}
        {camposReaproveitados.length > 0 && <Text style={s.helper}>Dados pessoais reaproveitados: {camposReaproveitados.join(', ')}.</Text>}
        <Text style={[s.label, { marginTop: space.md }]}>Leito livre</Text>
        <TouchableOpacity style={s.input} onPress={() => { Keyboard.dismiss(); setModalLeitos(true); }} disabled={loadingLeitos}>
          <Text style={{ color: leitoId ? colors.text : colors.muted }}>
            {loadingLeitos ? 'Carregando leitos…' : leitos.find((l) => l.id === leitoId)?.identificacao ?? (leitoId ? paciente?.leito : null) ?? 'Selecionar leito'}
          </Text>
        </TouchableOpacity>
        {!loadingLeitos && !leitos.length && <Text style={s.helper}>Não há leitos livres ativos neste setor.</Text>}
      </View>
      <TouchableOpacity style={s.btn} onPress={salvar} disabled={saving}>
        {saving ? <ActivityIndicator color={colors.onAction} /> : <Text style={s.btnText}>{editando ? 'Salvar alterações' : 'Salvar nova internação'}</Text>}
      </TouchableOpacity>
      <Modal visible={modalLeitos} transparent animationType={movimentoReduzido ? 'none' : 'slide'} onRequestClose={() => setModalLeitos(false)}>
        <View style={s.modalBackdrop}>
          <SafeAreaView edges={['bottom', 'left', 'right']} style={s.modalCard}>
            <Text style={s.modalTitle}>Escolha um leito livre</Text>
            <FlatList
              data={leitos}
              keyExtractor={(item) => item.id}
              ListEmptyComponent={<Text style={s.helper}>Nenhum leito livre disponível.</Text>}
              renderItem={({ item }) => (
                <TouchableOpacity style={s.leitoOption} onPress={() => { setLeitoId(item.id); setModalLeitos(false); }}>
                  <Text style={s.optionText}>{item.identificacao}</Text>
                  {leitoId === item.id && <Text style={s.selectedMark}>Selecionado</Text>}
                </TouchableOpacity>
              )}
            />
            {editando && paciente?.leito_id && !leitos.some((l) => l.id === paciente.leito_id) && (
              <TouchableOpacity style={s.leitoOption} onPress={() => { setLeitoId(paciente.leito_id); setModalLeitos(false); }}>
                <Text style={s.optionText}>{paciente.leito} (atual)</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={s.cancelButton} onPress={() => setModalLeitos(false)}><Text style={s.cancelText}>Fechar</Text></TouchableOpacity>
          </SafeAreaView>
        </View>
      </Modal>
    </FormScrollView>
  );
}

const criarEstilos = (colors) => StyleSheet.create({
  container: { padding: space.lg, backgroundColor: colors.bg, gap: space.lg, width: '100%', maxWidth: 720, alignSelf: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: space.lg, gap: space.sm, borderWidth: 1, borderColor: colors.border, ...shadow },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  codigo: { fontSize: 20, fontWeight: '700', color: colors.text },
  input: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: radius.sm, padding: space.md, fontSize: 16, color: colors.text, backgroundColor: colors.bg },
  btn: { backgroundColor: colors.action, padding: 16, borderRadius: radius.md, alignItems: 'center' },
  btnText: { color: colors.onAction, fontWeight: '700', fontSize: 16, textAlign: 'center' },
  helper: { color: colors.muted, fontSize: 13, marginTop: space.sm },
  modalBackdrop: { flex: 1, backgroundColor: '#0007', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, maxHeight: '70%' },
  modalTitle: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: space.md },
  leitoOption: { borderBottomWidth: 1, borderColor: colors.border, minHeight: 48, paddingVertical: space.md, flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'space-between' },
  optionText: { color: colors.text, fontSize: 16, flexShrink: 1 },
  selectedMark: { color: colors.primary, fontWeight: '700' },
  cancelButton: { marginTop: space.md, padding: space.md, alignItems: 'center' },
  cancelText: { color: colors.primary, fontWeight: '700' },
});
