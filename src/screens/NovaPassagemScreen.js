import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Alert, BackHandler, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import FormScrollView from '../components/FormScrollView';
import { useFocusEffect } from '@react-navigation/native';
import { HeaderBackButton } from '@react-navigation/elements';
import { useRegistroAtual } from '../context/RegistroAtualContext';
import { useAuth } from '../context/AuthContext';
import { passagensApi, checklistApi, ESTADOS_GERAIS, getMeuProfissionalId, getPerfilFormularioAtual } from '../services/api';
import { useTema } from '../context/TemaContext';
import { space, radius, shadow, estadoVisual } from '../theme.js';
import { NIVEIS_DEPENDENCIA } from '../utils/formatters';
import { AVISO_MIGRACAO_INTERNACAO, CODIGO_INTERNACAO_INDISPONIVEL, codigoInternacao } from '../utils/internacao';
import { agruparFicha, tituloFormulario } from '../utils/fichaLabels';
import { normalizarFuncaoFormulario } from '../utils/perfilFormulario';

const ETAPAS = ['Avaliação', 'Registro e cuidados', 'Revisão'];
const PRIORIDADES = { critico: 'Crítico', atencao: 'Atenção', rotina: 'Rotina' };

export default function NovaPassagemScreen({ route, navigation }) {
  const { colors, estilos: s } = useTema(criarEstilos);
  const { paciente, passagem } = route.params; // passagem existe => edição
  const { session, profissional } = useAuth();
  const { marcarRegistro } = useRegistroAtual();
  const usuarioId = session?.user?.id;
  const funcaoCadastro = normalizarFuncaoFormulario(profissional?.funcao);
  const codigo = codigoInternacao(paciente);
  const editando = !!passagem;
  const [etapa, setEtapa] = useState(0);
  const [estado, setEstado] = useState(passagem?.estado_geral ?? ESTADOS_GERAIS[0]);
  const [nivelDependencia, setNivelDependencia] = useState(passagem?.ficha?.nivel_dependencia ?? paciente?.nivel_dependencia ?? 'Cuidados Mínimos');
  const [dependenciaAlterada, setDependenciaAlterada] = useState(false);
  const [observacao, setObservacao] = useState(passagem?.observacao ?? '');
  const [itensChecklist, setItensChecklist] = useState([]);
  const [loadingChecklist, setLoadingChecklist] = useState(!!passagem?.id);
  const [erroChecklist, setErroChecklist] = useState('');
  const [tentativaChecklist, setTentativaChecklist] = useState(0);
  const [saving, setSaving] = useState(false);
  const salvando = useRef(false);
  const [consultaPerfil, setConsultaPerfil] = useState(null);
  const [tentativaPerfil, setTentativaPerfil] = useState(0);
  const [meuProfissionalId, setMeuProfissionalId] = useState(null);
  const [tipoFicha, setTipoFicha] = useState(passagem?.tipo_ficha ?? (paciente?.setor?.toLowerCase?.().includes('obst') ? 'obstetrica' : 'clinica'));
  const [ficha, setFicha] = useState(passagem?.ficha ?? {});
  const perfilAtual = consultaPerfil?.usuarioId === usuarioId && consultaPerfil?.funcaoCadastro === funcaoCadastro
    && consultaPerfil?.tentativa === tentativaPerfil ? consultaPerfil : null;
  const perfilFormulario = perfilAtual?.perfil;
  const ehEnfermeiro = perfilFormulario === 'enfermeiro';
  const perfilIncompativel = perfilFormulario && passagem?.perfil_formulario != null && passagem.perfil_formulario !== perfilFormulario;
  const salvamentoBloqueado = saving || loadingChecklist || !!erroChecklist || !perfilFormulario || perfilIncompativel;
  const atualizarFicha = (campo, valor) => setFicha((atual) => ({ ...atual, [campo]: valor }));
  const gruposFicha = tipoFicha === 'obstetrica' ? [
    ['Avaliação materna', [['consciencia','Consciência',['Lúcido','Confuso','Sonolento','Comunicativo','Não verbaliza','Gemente']],['dor','Dor',['Sim','Não']],['local_dor','Local da dor'],['respiracao','Padrão respiratório',['Eupneico','Dispneico','Tosse produtiva','Tosse improdutiva']],['dieta','Dieta',['ABDVO','APDVO','ARDVO']],['acesso','Acesso venoso',['MSD','MSE','Sem acesso','Salinizado','Soroterapia']],['utero','Útero',['Contraído abaixo da cicatriz umbilical','Contraído na altura da cicatriz umbilical','Contraído acima da cicatriz umbilical']],['loquios','Lóquios',['Pequena quantidade','Quantidade moderada','Grande quantidade']],['curativo','Curativo',['Sim','Não']],['local_curativo','Local / aspecto do curativo'],['eliminacao_vesical','Eliminação vesical',['Presentes','Ausentes','SVA','SVD']],['quantidade_svd','Quantidade / irrigação'],['eliminacao_intestinal','Eliminação intestinal',['Presentes','Ausentes']]]],
    ['Sinais vitais', [['pa','PA'],['fc','FC'],['fr','FR'],['tax','Temperatura'],['sat','Saturação'],['hgt','HGT']]],
    ['Recém-nascido (se aplicável)', [['rn_sexo','Sexo do RN',['Feminino','Masculino']],['rn_dieta','Dieta do RN',['Seio materno','Fórmula']],['rn_diurese','Diurese',['Presente','Ausente']],['rn_meconio','Mecônio',['Presente','Ausente']],['rn_sinais','Sinais vitais do RN']]],
  ] : [
    ['Avaliação clínica', [['consciencia','Consciência',['Lúcido','Confuso','Sonolento','Comunicativo','Não verbaliza','Gemente']],['dor','Dor',['Sim','Não']],['local_dor','Local da dor'],['respiracao','Padrão respiratório',['Eupneico','Dispneico','O₂ óculos nasal','O₂ máscara de Hudson','Tosse produtiva','Tosse improdutiva']],['oxigenio','Oxigênio (L/min)'],['dieta','Dieta',['ABDVO','APDVO','ARDVO','NPO','SNE','SNG aberta']],['dieta_detalhe','Dieta / velocidade (ml/h)'],['acesso','Acesso venoso',['MSD','MSE','Central','Sem acesso','Salinizado','Soroterapia','Bomba de infusão']],['acesso_detalhe','Acesso / infusão (ml/h)'],['abdomen','Abdômen',['Flácido','Globoso','Distendido','Timpânico']],['curativo','Curativo',['Sim','Não']],['curativo_detalhe','Local / aspecto do curativo'],['dreno','Drenos',['Penrose','Sump','Portovac','Tórax']],['dreno_detalhe','Secreção / quantidade'],['eliminacao_vesical','Eliminação vesical',['Presentes','Ausentes','SVA','SVD','Irrigação']],['eliminacao_vesical_detalhe','Débito / detalhe'],['eliminacao_intestinal','Eliminação intestinal',['Presentes','Ausentes','Fralda']]]],
    ['Sinais vitais', [['pa','PA'],['fc','FC'],['fr','FR'],['tax','Temperatura'],['sat','Saturação'],['hgt','HGT']]],
  ];

  const voltarEtapa = useCallback(() => {
    if (!salvando.current) setEtapa((atual) => Math.max(0, atual - 1));
  }, []);

  useEffect(() => {
    navigation.setOptions({
      gestureEnabled: etapa === 0,
      headerBackVisible: etapa === 0,
      headerLeft: etapa === 0 ? undefined : () => (
        <HeaderBackButton accessibilityLabel="Voltar uma etapa" tintColor={colors.primary} onPress={voltarEtapa} />
      ),
    });
  }, [colors.primary, etapa, navigation, voltarEtapa]);

  useFocusEffect(useCallback(() => {
    if (etapa === 0) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      voltarEtapa();
      return true;
    });
    return () => listener.remove();
  }, [etapa, voltarEtapa]));

  useFocusEffect(useCallback(() => {
    if (!usuarioId || (editando && passagem.rascunho !== true)) return;
    let ativo = true;
    setConsultaPerfil(null);
    const consulta = { usuarioId, funcaoCadastro, tentativa: tentativaPerfil };
    getPerfilFormularioAtual()
      .then((perfil) => { if (ativo) setConsultaPerfil({ ...consulta, perfil }); })
      .catch((erro) => { if (ativo) setConsultaPerfil({ ...consulta, erro: erro.message }); });
    return () => { ativo = false; };
  }, [usuarioId, funcaoCadastro, tentativaPerfil, editando, passagem?.rascunho]));

  useEffect(() => {
    let ativo = true;
    setMeuProfissionalId(null);
    getMeuProfissionalId()
      .then((id) => { if (ativo) setMeuProfissionalId(id); })
      .catch((erro) => { if (ativo) Alert.alert('Erro', erro.message); });
    return () => { ativo = false; };
  }, [usuarioId]);

  useEffect(() => {
    if (!passagem?.id || passagem.rascunho !== true) { setLoadingChecklist(false); return; }
    let ativo = true;
    setLoadingChecklist(true);
    setErroChecklist('');
    checklistApi.listByPassagem(passagem.id)
      .then((items) => { if (ativo) setItensChecklist(items.map(({ confirmacoes, ...item }) => item)); })
      .catch(() => { if (ativo) setErroChecklist('Não foi possível carregar os cuidados desta passagem.'); })
      .finally(() => { if (ativo) setLoadingChecklist(false); });
    return () => { ativo = false; };
  }, [passagem?.id, passagem?.rascunho, usuarioId, tentativaChecklist]);

  const addItemChecklist = () => setItensChecklist((prev) => [...prev, { descricao: '', prioridade: 'rotina' }]);
  const setItemChecklist = (idx, patch) => setItensChecklist((prev) => prev.map((item, i) => i === idx ? { ...item, ...patch } : item));
  const removeItemChecklist = (idx) => setItensChecklist((prev) => prev.filter((_, i) => i !== idx));

  const salvar = async (rascunho = true) => {
    if (salvando.current || salvamentoBloqueado) return;
    if (editando && passagem.rascunho !== true) { Alert.alert('Passagem finalizada', 'Este registro está disponível somente para consulta.'); return; }
    if (ehEnfermeiro && !NIVEIS_DEPENDENCIA.some((item) => item.valor === nivelDependencia)) {
      Alert.alert('Nível de dependência', 'Selecione um nível de dependência antes de salvar.');
      return;
    }
    salvando.current = true;
    setSaving(true);
    try {
      const dados = {
        perfil_formulario: perfilFormulario,
        estado_geral: ehEnfermeiro ? estado : null,
        observacao: observacao.trim(),
        itensChecklist,
        ficha: ehEnfermeiro ? { ...ficha, nivel_dependencia: nivelDependencia } : ficha,
        atualizarDependencia: ehEnfermeiro && dependenciaAlterada,
        tipo_ficha: tipoFicha,
        rascunho,
      };
      const salvo = editando ? await passagensApi.update(passagem.id, dados)
        : await passagensApi.create({ ...dados, paciente_id: paciente.id });
      marcarRegistro(paciente.id, meuProfissionalId, salvo?.id ?? passagem?.id);

      if (montadoRef.current) navigation.goBack();
    } catch (e) {
      Alert.alert('Erro', e.message);
      if (e.code === 'PERFIL_FORMULARIO_ALTERADO' || e.code === '42501') setTentativaPerfil((numero) => numero + 1);
    } finally {
      salvando.current = false;
      setSaving(false);
    }
  };

  if (editando && passagem.rascunho !== true) return <View style={s.container}><Text style={s.titulo}>Passagem finalizada</Text><Text style={s.helper}>Este registro está disponível somente para consulta no histórico.</Text></View>;

  const cabecalho = (
    <View>
      <Text style={s.helper}>Passagem de plantão</Text>
      <Text accessibilityRole="header" style={s.titulo}>{paciente.identificacao}</Text>
      <Text style={s.helper}>{codigo ?? CODIGO_INTERNACAO_INDISPONIVEL}{paciente.leito ? ` · Leito ${paciente.leito}` : ''}</Text>
      {!codigo && <Text accessibilityRole="alert" style={s.helper}>{AVISO_MIGRACAO_INTERNACAO}</Text>}
    </View>
  );

  if (!perfilFormulario || perfilIncompativel) {
    return (
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={s.container}>
        {cabecalho}
        {perfilIncompativel ? (
          <View style={s.card}>
            <Text accessibilityRole="alert" style={s.helper}>Este rascunho pertence a outro tipo de formulário. Registre uma nova passagem.</Text>
            <TouchableOpacity accessibilityRole="button" style={s.btn} onPress={() => navigation.replace('NovaPassagem', { paciente })}>
              <Text style={s.btnText}>Registrar nova passagem</Text>
            </TouchableOpacity>
          </View>
        ) : perfilAtual?.erro ? (
          <View style={s.card}>
            <Text accessibilityRole="alert" style={s.helper}>{perfilAtual.erro}</Text>
            <TouchableOpacity accessibilityRole="button" style={s.btn} onPress={() => setTentativaPerfil((numero) => numero + 1)}>
              <Text style={s.btnText}>Tentar novamente</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View accessibilityLiveRegion="polite" style={s.carregandoPerfil}>
            <ActivityIndicator color={colors.primary} />
            <Text style={s.helper}>Verificando sua função profissional…</Text>
          </View>
        )}
      </ScrollView>
    );
  }

  const ultimaEtapa = etapa === ETAPAS.length - 1;
  const cuidadosParaRevisar = ultimaEtapa ? itensChecklist.filter((item) => item.descricao?.trim()) : [];
  const respostasParaRevisar = ultimaEtapa ? agruparFicha(Object.fromEntries(Object.entries(ficha).filter(
    ([campo]) => !['estado_geral', 'nivel_dependencia', '_atualizar_dependencia'].includes(campo),
  ))) : [];

  return (
    <FormScrollView key={etapa} style={{ backgroundColor: colors.bg }} contentContainerStyle={s.container}>
      {cabecalho}
      {paciente.data_nascimento ? <Text style={s.helper}>Nascimento: {paciente.data_nascimento.split('-').reverse().join('/')}</Text> : null}

      <View style={s.progresso}>
        <View style={s.barras} importantForAccessibility="no">
          {ETAPAS.map((rotulo, indice) => <View key={rotulo} style={[s.barra, indice <= etapa && s.barraAtiva]} />)}
        </View>
        <Text style={s.numeroEtapa}>Etapa {etapa + 1} de {ETAPAS.length}</Text>
        <Text accessibilityRole="header" style={s.etapaTitulo}>{ETAPAS[etapa]}</Text>
      </View>

      {etapa === 0 && <>
        <View style={s.card}>
          <Text accessibilityRole="header" style={s.label}>{tituloFormulario(perfilFormulario)}</Text>
          <Text style={s.helper}>Os campos começam em branco. Marque ou preencha somente o que foi observado; você pode salvar e continuar depois.</Text>
          <View style={s.chips}>{[['clinica','Clínica / cirúrgica'],['obstetrica','Obstetrícia']].map(([value,label]) => <TouchableOpacity key={value} style={[s.chip, tipoFicha === value && s.templateSelected]} onPress={() => setTipoFicha(value)}><Text style={{ color: colors.text, fontFamily: 'Inter_700Bold' }}>{label}</Text></TouchableOpacity>)}</View>
        </View>

        {ehEnfermeiro && <>
          <View style={s.card}>
            <Text accessibilityRole="header" style={s.label}>Estado geral</Text>
            <View style={s.chips}>
              {ESTADOS_GERAIS.map((c) => {
                const v = estadoVisual(c, colors);
                const on = estado === c;
                return (
                  <TouchableOpacity
                    key={c}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={[s.chip, { borderColor: v.cor, backgroundColor: v.fundo }, on && s.classificacaoSelecionada]}
                    onPress={() => setEstado(c)}
                  >
                    <Text style={{ color: v.cor, fontFamily: 'Inter_700Bold' }}>{on ? '✓ ' : ''}{c}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View style={s.card}>
            <Text style={s.label}>Nível de dependência (Enfermagem)</Text>
            <View style={s.chips}>
              {NIVEIS_DEPENDENCIA.map((item) => {
                const on = nivelDependencia === item.valor;
                return (
                  <TouchableOpacity
                    key={item.valor}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={[
                      s.chip,
                      { borderColor: item.cor, backgroundColor: item.fundo },
                      on && s.classificacaoSelecionada,
                    ]}
                    onPress={() => { setNivelDependencia(item.valor); setDependenciaAlterada(true); }}
                  >
                    <Text style={{ color: item.cor, fontFamily: 'Inter_700Bold' }}>
                      {on ? '✓ ' : ''}{item.rotulo}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </>}
        {gruposFicha.map(([grupo, campos]) => (
          <View key={grupo} style={s.card}>
            <Text accessibilityRole="header" style={s.label}>{grupo}</Text>
            {campos.map(([campo, rotulo, opcoes]) => (
              <View key={campo} style={s.field}>
                <Text style={s.fieldLabel}>{rotulo}</Text>
                {opcoes ? <View style={s.chips}>
                  {opcoes.map((opcao) => {
                    const marcada = ficha[campo] === opcao;
                    return (
                      <TouchableOpacity key={opcao} accessibilityRole="checkbox" accessibilityState={{ checked: marcada }}
                        style={[s.option, marcada && s.optionSelected]} onPress={() => atualizarFicha(campo, marcada ? '' : opcao)}>
                        <Text style={[s.optionText, marcada && s.optionTextSelected]}>{marcada ? '✓ ' : ''}{opcao}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View> : (
                  <TextInput accessibilityLabel={rotulo} style={s.input} value={ficha[campo] ?? ''}
                    onChangeText={(valor) => atualizarFicha(campo, valor)} placeholder="Preencher se aplicável" placeholderTextColor={colors.placeholder} />
                )}
              </View>
            ))}
          </View>
        ))}
        <View style={s.card}>
          <Text style={s.label}>Intercorrências</Text>
          <TextInput accessibilityLabel="Intercorrências" style={s.input} value={ficha.intercorrencias ?? ''}
            onChangeText={(valor) => atualizarFicha('intercorrencias', valor)}
            placeholder="Intercorrências" placeholderTextColor={colors.placeholder} multiline />
        </View>
      </>}

      {etapa === 1 && <>
        <View style={s.card}>
          <Text style={s.label}>Registro do turno</Text>
          <TextInput accessibilityLabel="Registro do turno" style={[s.input, { minHeight: 120 }]} multiline value={observacao} onChangeText={setObservacao} textAlignVertical="top" placeholder="Como o paciente está, o que aconteceu no plantão..." placeholderTextColor={colors.placeholder} />
        </View>

        <View style={s.card}>
          <Text style={s.label}>Cuidados para o próximo plantão</Text>
          <Text style={s.helper}>Registre pendências e cuidados, informe a prioridade e a próxima equipe confirmará o recebimento.</Text>
          {!loadingChecklist && !erroChecklist && itensChecklist.map((item, idx) => (
            <View key={item.id ?? `check-${idx}`} style={s.checkItem}>
              {item.cancelado_em || item.cancelarAgora ? (
                <View style={s.confirmedChecklistItem}>
                  <Text style={s.confirmedChecklistText}>{item.descricao}</Text>
                  <Text style={s.helper}>Cancelado · mantido no histórico</Text>
                </View>
              ) : item.confirmado || (item.id && String(item.registrado_por) !== String(meuProfissionalId)) ? (
                <View style={s.confirmedChecklistItem}>
                  <Text style={s.confirmedChecklistText}>{item.descricao}</Text>
                  <Text style={s.helper}>{item.confirmado ? 'Confirmado · não pode ser alterado' : 'Registrado por outro profissional · sem permissão para editar'}</Text>
                </View>
              ) : <>
                <TextInput accessibilityLabel={`Cuidado ou pendência ${idx + 1}`} style={s.input} multiline textAlignVertical="top" value={item.descricao} onChangeText={(descricao) => setItemChecklist(idx, { descricao })} placeholder="Item a verificar" placeholderTextColor={colors.placeholder} />
                <TouchableOpacity style={s.removeChecklist} onPress={() => item.id ? setItemChecklist(idx, { cancelarAgora: true }) : removeItemChecklist(idx)}><Text style={s.del}>{item.id ? 'Cancelar item' : 'Remover'}</Text></TouchableOpacity>
                {!item.id && <View style={s.priorityRow}>
                  {Object.entries(PRIORIDADES).map(([value, label]) => (
                    <TouchableOpacity key={value} style={[s.priorityChip, item.prioridade === value && s[`priority${value[0].toUpperCase()}${value.slice(1)}Selected`]]} onPress={() => setItemChecklist(idx, { prioridade: value })}>
                      <Text style={[s.priorityText, item.prioridade === value && s.priorityTextSelected]}>{label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>}
              </>}
            </View>
          ))}
          {!loadingChecklist && !erroChecklist && <TouchableOpacity style={s.addChecklist} onPress={addItemChecklist}>
            <Text style={s.addChecklistText}>+ Adicionar cuidado ou pendência</Text>
          </TouchableOpacity>}
        </View>
      </>}

      {ultimaEtapa && <>
        <View style={s.card}>
          <Text style={s.label}>{tituloFormulario(perfilFormulario, tipoFicha)}</Text>
          {ehEnfermeiro && <>
            <Text style={s.fieldLabel}>Estado geral</Text>
            <Text style={s.resposta}>{estado}</Text>
            <Text style={s.fieldLabel}>Nível de dependência</Text>
            <Text style={s.resposta}>{nivelDependencia}</Text>
          </>}
          {respostasParaRevisar.map((grupo) => (
            <View key={grupo.titulo} style={s.formSection}>
              <Text style={s.fieldLabel}>{grupo.titulo}</Text>
              {grupo.campos.map(({ campo, rotulo, valor }) => <Text key={campo} style={s.resposta}>{rotulo} · {valor}</Text>)}
            </View>
          ))}
        </View>
        <View style={s.card}>
          <Text style={s.label}>Registro do turno</Text>
          <Text style={s.resposta}>{observacao.trim() || 'Sem observações registradas.'}</Text>
        </View>
        {!loadingChecklist && !erroChecklist && <View style={s.card}>
          <Text style={s.label}>Cuidados para o próximo plantão</Text>
          {cuidadosParaRevisar.length === 0 && <Text style={s.helper}>Nenhum cuidado informado.</Text>}
          {cuidadosParaRevisar.map((item, indice) => (
            <View key={item.id ?? indice} style={s.checkItem}>
              <Text style={s.resposta}>{item.descricao.trim()}</Text>
              <Text style={s.helper}>
                {PRIORIDADES[item.prioridade]}
                {item.cancelado_em || item.cancelarAgora ? ' · Cancelado' : item.confirmado ? ' · Recebimento confirmado' : ''}
              </Text>
            </View>
          ))}
        </View>}
      </>}

      {loadingChecklist && <View accessibilityLiveRegion="polite" style={s.carregandoPerfil}>
        <ActivityIndicator color={colors.primary} />
        <Text style={s.helper}>Carregando cuidados…</Text>
      </View>}
      {!!erroChecklist && <View style={s.card}>
        <Text accessibilityRole="alert" style={s.helper}>{erroChecklist}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => setTentativaChecklist((numero) => numero + 1)} style={s.addChecklist}>
          <Text style={s.addChecklistText}>Recarregar cuidados</Text>
        </TouchableOpacity>
      </View>}

      <View style={s.rodape}>
        {ultimaEtapa ? (
          <TouchableOpacity accessibilityRole="button" style={[s.btn, salvamentoBloqueado && s.btnDesabilitado]} onPress={() => Alert.alert('Finalizar passagem?', 'Após finalizar, o registro não poderá ser editado ou excluído. A próxima equipe poderá consultar e confirmar o recebimento dos cuidados.', [{ text: 'Continuar preenchendo', style: 'cancel' }, { text: 'Finalizar definitivamente', onPress: () => salvar(false) }])} disabled={salvamentoBloqueado}>
            <Text style={[s.btnText, salvamentoBloqueado && { color: colors.disabled }]}>Finalizar passagem definitivamente</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity accessibilityRole="button" style={s.btn} disabled={saving} onPress={() => setEtapa(etapa + 1)}>
            <Text style={s.btnText}>{etapa === 0 ? 'Continuar para registro e cuidados' : 'Revisar passagem'}</Text>
          </TouchableOpacity>
        )}
        {etapa > 0 && <TouchableOpacity accessibilityRole="button" style={s.link} disabled={saving} onPress={voltarEtapa}>
          <Text style={s.linkTexto}>Voltar uma etapa</Text>
        </TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" style={[s.btn, s.rascunhoBtn, salvamentoBloqueado && s.btnDesabilitado]} onPress={() => salvar(true)} disabled={salvamentoBloqueado}>
          {saving ? <ActivityIndicator color={colors.disabled} /> : <Text style={[s.btnText, { color: salvamentoBloqueado ? colors.disabled : colors.primary }]}>Salvar rascunho e continuar depois</Text>}
        </TouchableOpacity>
      </View>
    </FormScrollView>
  );
}

const criarEstilos = (colors) => StyleSheet.create({
  container: { padding: 20, gap: space.lg, flexGrow: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  titulo: { fontFamily: 'Inter_700Bold', color: colors.text, fontSize: 27, letterSpacing: -0.8 },
  progresso: { gap: space.sm },
  barras: { flexDirection: 'row', gap: 7 },
  barra: { flex: 1, height: 4, borderRadius: 4, backgroundColor: colors.border },
  barraAtiva: { backgroundColor: colors.primary },
  numeroEtapa: { fontFamily: 'Inter_600SemiBold', fontSize: 12, letterSpacing: 1.3, textTransform: 'uppercase', color: colors.muted },
  etapaTitulo: { color: colors.text, fontFamily: 'Inter_700Bold', fontSize: 23, letterSpacing: -0.5 },
  carregandoPerfil: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm, borderWidth: 1, borderColor: colors.border, ...shadow },
  label: { fontSize: 14, lineHeight: 22, fontFamily: 'Inter_600SemiBold', color: colors.text },
  input: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: radius.sm, padding: space.md, fontFamily: 'Inter_400Regular', fontSize: 16, color: colors.text, backgroundColor: colors.input },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { maxWidth: '100%', minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: 8 },
  classificacaoSelecionada: { borderWidth: 2 },
  del: { color: colors.danger, fontFamily: 'Inter_600SemiBold' },
  removeChecklist: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: space.sm },
  helper: { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 22 },
  confirmedChecklistItem: { gap: space.xs },
  confirmedChecklistText: { color: colors.text, fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  checkItem: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.md, gap: space.sm },
  priorityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  priorityChip: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  priorityCriticoSelected: { backgroundColor: colors.dangerBg, borderColor: colors.danger },
  priorityAtencaoSelected: { backgroundColor: colors.warningBg, borderColor: colors.warning },
  priorityRotinaSelected: { backgroundColor: colors.successBg, borderColor: colors.success },
  priorityText: { color: colors.muted, fontSize: 12, fontFamily: 'Inter_700Bold' },
  priorityTextSelected: { color: colors.text },
  addChecklist: {
    maxWidth: '100%',
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: colors.soft,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: 10,
    alignSelf: 'flex-start',
    marginTop: space.xs,
  },
  addChecklistText: { color: colors.primary, fontFamily: 'Inter_700Bold', fontSize: 13 },
  templateSelected: { backgroundColor: colors.soft, borderColor: colors.primary },
  formSection: { borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md, gap: space.sm },
  field: { gap: 8, paddingVertical: 8 },
  fieldLabel: { color: colors.text, fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  option: { maxWidth: '100%', borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 12, minHeight: 48, justifyContent: 'center' },
  optionSelected: { backgroundColor: colors.soft, borderColor: colors.primary, borderWidth: 2 },
  optionText: { color: colors.text, fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 24 },
  optionTextSelected: { color: colors.primary, fontFamily: 'Inter_700Bold' },
  btn: { backgroundColor: colors.action, padding: 16, borderRadius: radius.md, alignItems: 'center', marginTop: space.sm },
  btnText: { color: colors.onAction, fontFamily: 'Inter_700Bold', fontSize: 16, textAlign: 'center' },
  rascunhoBtn: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary },
  rodape: { gap: space.sm },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.sm },
  linkTexto: { color: colors.primary, fontFamily: 'Inter_600SemiBold', fontSize: 14, textAlign: 'center' },
  resposta: { color: colors.body, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22 },
  btnDesabilitado: { backgroundColor: colors.disabledBg, borderColor: colors.border },
});
