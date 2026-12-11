import { useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { buscarAlertaPlantao } from '../services/alertasPlantao';
import { useTema } from '../context/TemaContext';
import { fontes, radius, space } from '../theme';

const INTERVALO_CONSULTA = 60_000;
const HORA_BRASILIA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export default function AlertaPlantao({ usuarioId }) {
  const { estilos: s, movimentoReduzido } = useTema(criarEstilos);
  const [alerta, setAlerta] = useState(null);
  const [erro, setErro] = useState('');
  const [verificando, setVerificando] = useState(false);
  const tentarNovamente = useRef(null);
  const janelaReconhecida = useRef(null);

  useEffect(() => {
    let montado = true;
    let emPrimeiroPlano = AppState.currentState == null || AppState.currentState === 'active';
    let consultaAtual = null;
    let consultaAoRetornar = false;

    async function consultar() {
      if (!montado || !emPrimeiroPlano) return;
      if (consultaAtual) {
        if (consultaAtual.signal.aborted) consultaAoRetornar = true;
        return;
      }

      const controller = new AbortController();
      consultaAtual = controller;
      setVerificando(true);
      try {
        const resultado = await buscarAlertaPlantao(controller.signal);
        if (!montado || controller.signal.aborted) return;

        setErro('');
        if (!resultado.ativo || !resultado.pendentes.length) {
          janelaReconhecida.current = null;
          setAlerta(null);
        } else if (resultado.janela_id !== janelaReconhecida.current) {
          setAlerta(resultado);
        }
      } catch (falha) {
        if (montado && !controller.signal.aborted) {
          setAlerta(null);
          setErro(falha.message || 'Não foi possível verificar as pendências do plantão.');
        }
      } finally {
        consultaAtual = null;
        if (montado && emPrimeiroPlano) {
          setVerificando(false);
          if (consultaAoRetornar) {
            consultaAoRetornar = false;
            consultar();
          }
        }
      }
    }

    const listener = AppState.addEventListener('change', (estado) => {
      const ativo = estado === 'active';
      if (ativo === emPrimeiroPlano) return;
      emPrimeiroPlano = ativo;
      if (ativo) {
        janelaReconhecida.current = null;
        consultar();
      } else {
        consultaAoRetornar = false;
        consultaAtual?.abort();
        setAlerta(null);
        setErro('');
        setVerificando(false);
      }
    });

    tentarNovamente.current = consultar;
    const timer = setInterval(consultar, INTERVALO_CONSULTA);
    consultar();

    return () => {
      montado = false;
      consultaAtual?.abort();
      tentarNovamente.current = null;
      clearInterval(timer);
      listener.remove();
    };
  }, [usuarioId]);

  if (!alerta) {
    if (!erro) return null;
    return (
      <SafeAreaView edges={['bottom', 'left', 'right']} style={s.faixa}>
        <View style={s.aviso}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.erro}>{erro}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: verificando, busy: verificando }}
            disabled={verificando}
            onPress={() => tentarNovamente.current?.()}
            style={s.tentar}
          >
            <Text style={s.tentarTexto}>{verificando ? 'Verificando…' : 'Tentar novamente'}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const fechar = () => {
    janelaReconhecida.current = alerta.janela_id;
    setAlerta(null);
  };
  const quantidade = alerta.pendentes.length;
  const resumo = quantidade === 1 ? '1 paciente sem passagem finalizada' : `${quantidade} pacientes sem passagem finalizada`;

  return (
    <Modal visible transparent animationType={movimentoReduzido ? 'none' : 'fade'} onRequestClose={fechar}>
      <SafeAreaView style={s.fundoModal}>
        <View accessibilityViewIsModal style={s.modal}>
          <View style={s.cabecalho}>
            <Text accessibilityRole="header" style={s.titulo}>Fim de plantão</Text>
            <Text style={s.meta}>Encerramento às {HORA_BRASILIA.format(new Date(alerta.fim_turno))} · horário de Brasília</Text>
            <Text style={s.resumo}>{resumo} neste turno.</Text>
          </View>
          <FlatList
            style={s.lista}
            data={alerta.pendentes}
            keyExtractor={(paciente) => String(paciente.id)}
            ItemSeparatorComponent={() => <View style={s.divisor} />}
            renderItem={({ item }) => (
              <View style={s.linha}>
                <Text style={s.nome}>{item.identificacao}</Text>
                <Text style={s.codigo}>{item.codigo_internacao}</Text>
                <Text style={s.meta}>{item.setor || 'Setor não informado'} · {item.leito ? `Leito ${item.leito}` : 'Sem leito informado'}</Text>
                <Text style={s.situacao}>{item.tem_rascunho ? 'Rascunho' : 'Sem registro'}</Text>
              </View>
            )}
          />
          <View style={s.rodape}>
            <TouchableOpacity accessibilityRole="button" onPress={fechar} style={s.entendi}>
              <Text style={s.entendiTexto}>Entendi</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const criarEstilos = (colors) => StyleSheet.create({
  fundoModal: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.lg, backgroundColor: '#211B2890' },
  modal: { width: '100%', maxWidth: 520, maxHeight: '100%', flexShrink: 1, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  cabecalho: { paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.md, gap: space.xs },
  titulo: { fontFamily: fontes.bold, fontSize: 22, color: colors.text },
  resumo: { fontFamily: fontes.semibold, fontSize: 15, lineHeight: 22, color: colors.text, marginTop: space.xs },
  lista: { flexGrow: 0, flexShrink: 1, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  linha: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs },
  divisor: { height: 1, marginHorizontal: space.lg, backgroundColor: colors.border },
  nome: { fontFamily: fontes.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  codigo: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  meta: { fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  situacao: { fontFamily: fontes.semibold, fontSize: 14, lineHeight: 20, color: colors.warning },
  rodape: { padding: space.lg },
  entendi: { alignSelf: 'flex-end', alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: space.xl, paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: colors.action },
  entendiTexto: { fontFamily: fontes.semibold, color: colors.onAction, fontSize: 15 },
  faixa: { backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.border },
  aviso: { paddingHorizontal: space.lg, paddingVertical: space.xs, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  erro: { flexGrow: 1, flexShrink: 1, fontFamily: fontes.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  tentar: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  tentarTexto: { fontFamily: fontes.semibold, fontSize: 14, color: colors.primary },
});
