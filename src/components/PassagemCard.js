import React, { useState } from 'react';
import { View, Text, Pressable, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import {
  Check,
  ClipboardList,
  CircleAlert,
  ChevronDown,
  LockKeyhole,
  ClipboardCheck,
  CheckSquare,
  Square,
} from 'lucide-react-native';
import EstadoBadge from './EstadoBadge';
import { useTema } from '../context/TemaContext';
import { marca, formatData } from '../theme.js';
import { agruparFicha, tituloFormulario } from '../utils/fichaLabels';
import { STATUS_PENDENCIA } from '../services/api';

export function AvisoCuidado({ cuidados }) {
  const { estilos: s } = useTema(criarEstilos);
  const quantidade = cuidados.filter(
    (i) => i.prioridade === 'critico' && !i.confirmado && !i.cancelado_em,
  ).length;
  if (!quantidade) return null;
  return (
    <View style={s.aviso}>
      <Text accessibilityRole="header" style={s.avisoTitulo}>
        O cuidado precisa de você.
      </Text>
      <Text style={s.avisoTexto}>
        {quantidade} {quantidade === 1 ? 'item crítico aguarda' : 'itens críticos aguardam'} confirmação de
        recebimento.
      </Text>
    </View>
  );
}

export function CuidadosLista({ cuidados = [], profissionalId, onConfirmar, rascunho = false }) {
  const { colors, estilos: s } = useTema(criarEstilos);
  const ordenados = [...cuidados].sort(
    (a, b) =>
      Number(!!(a.confirmado || a.cancelado_em)) - Number(!!(b.confirmado || b.cancelado_em)) ||
      { critico: 0, atencao: 1, rotina: 2 }[a.prioridade] -
        { critico: 0, atencao: 1, rotina: 2 }[b.prioridade],
  );
  return ordenados.map((c) => {
    const pendente = !c.confirmado && !c.cancelado_em;
    const Icone = c.confirmado ? Check : c.prioridade === 'critico' ? CircleAlert : ClipboardList;
    const confirmacao = c.confirmacoes?.[0];
    return (
      <View key={c.id} style={s.cuidado}>
        <View style={[s.simbolo, pendente && { backgroundColor: colors.warningBg }]}>
          <Icone size={15} strokeWidth={1.8} color={pendente ? colors.warning : colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {pendente && c.prioridade === 'critico' && (
            <Text style={s.critico}>Crítico · recebimento obrigatório</Text>
          )}
          <Text style={s.cuidadoNome}>{c.descricao}</Text>
          <Text style={s.meta}>
            {c.cancelado_em
              ? 'Cancelado · mantido no histórico'
              : c.confirmado
                ? `Recebido por ${confirmacao?.profissionais?.nome ?? confirmacao?.confirmado_por ?? 'profissional'} · ${formatData(confirmacao?.confirmado_em)}`
                : `${{ critico: 'Crítico', atencao: 'Atenção', rotina: 'Rotina' }[c.prioridade]} · Aguardando recebimento`}
          </Text>
          {pendente &&
            !rascunho &&
            profissionalId != null &&
            String(c.registrado_por) !== String(profissionalId) && (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => onConfirmar?.(c)}
                style={s.confirmar}
              >
                <Text style={s.confirmarTexto}>Confirmar recebimento</Text>
              </TouchableOpacity>
            )}
        </View>
      </View>
    );
  });
}

export default function PassagemCard({
  item,
  destaque,
  expandido,
  onToggle,
  onEdit,
  onDelete,
  cuidados = [],
  profissionalId,
  onConfirmar,
  mostrarAviso = true,
  avaliacao,
}) {
  const { colors, estilos: s } = useTema(criarEstilos);
  const { width } = useWindowDimensions();
  const estreito = width < 380;
  const [formularioAberto, setFormularioAberto] = useState(false);
  const grupos = agruparFicha(item.ficha ?? {});
  const aberto = !onToggle || expandido;
  const pendencias = item.pendencias ?? [];
  const autor = item.profissionais?.nome ?? 'Profissional não informado';
  const perfil = tituloFormulario(item.perfil_formulario, item.tipo_ficha);
  const header = destaque ? (
    <View style={[s.topoAnterior, estreito && { padding: 16 }]}>
      <View pointerEvents="none" style={s.anel} />
      <Text style={s.kicker}>O QUE VOCÊ RECEBEU</Text>
      <View style={s.linhaTitulo}>
        <Text style={[s.tituloAnterior, estreito && { fontSize: 20 }]}>Passagem anterior</Text>
        <View style={s.finalizada}>
          <LockKeyhole size={13} color={marca.lima} />
          <Text style={s.finalizadaTexto}>Finalizada</Text>
        </View>
      </View>
      <View style={s.autoria}>
        <View style={s.iniciais}>
          <Text style={s.iniciaisTexto}>
            {autor
              .split(/\s+/)
              .slice(0, 2)
              .map((n) => n[0])
              .join('')}
          </Text>
        </View>
        <Text style={s.autorAnterior}>
          {autor} ·{' '}
          {item.perfil_formulario === 'enfermeiro'
            ? 'Enfermeiro'
            : item.perfil_formulario === 'tecnico'
              ? 'Técnico de enfermagem'
              : 'Formulário legado'}{' '}
          · {formatData(item.finalizada_em ?? item.data_hora)}
        </Text>
      </View>
    </View>
  ) : (
    <View style={s.historicoTopo}>
      <View style={{ flex: 1 }}>
        <Text style={s.historicoData}>
          {formatData(item.data_hora)} · {item.rascunho ? 'Em preenchimento' : 'Finalizada'}
        </Text>
        <Text style={s.meta}>
          {autor} · {perfil}
        </Text>
      </View>
      {onToggle && (
        <ChevronDown size={16} color={colors.muted} style={aberto && { transform: [{ rotate: '180deg' }] }} />
      )}
    </View>
  );
  return (
    <View style={destaque ? s.anterior : s.historico}>
      {onToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${aberto ? 'Ocultar' : 'Ver'} registro de ${autor}`}
          accessibilityState={{ expanded: !!aberto }}
          onPress={onToggle}
        >
          {header}
        </Pressable>
      ) : (
        header
      )}
      {aberto && (
        <View style={[destaque ? s.corpoAnterior : s.corpoHistorico, destaque && estreito && { padding: 16 }]}>
          {!item.rascunho && mostrarAviso && <AvisoCuidado cuidados={cuidados} />}
          <View style={s.estado}>
            <EstadoBadge estado={(avaliacao ?? item).estado_geral} small />
            {destaque && (
              <Text style={s.meta}>
                Última avaliação de enfermagem
                {avaliacao && avaliacao.id !== item.id
                  ? ` · ${avaliacao.profissionais?.nome ?? ''} · ${formatData(avaliacao.finalizada_em ?? avaliacao.data_hora)}`
                  : ''}
              </Text>
            )}
          </View>
          <Text style={s.resumo}>{item.observacao || 'Nenhuma observação adicional registrada.'}</Text>
          <View style={s.cuidadosTitulo}>
            <ClipboardCheck size={16} color={colors.text} />
            <Text style={s.subtitulo}>
              {destaque ? 'Cuidados para este turno' : 'Cuidados para o próximo plantão'}
            </Text>
          </View>
          {!cuidados.length && <Text style={s.meta}>Nenhum cuidado adicional registrado.</Text>}
          <CuidadosLista
            cuidados={cuidados}
            profissionalId={profissionalId}
            onConfirmar={onConfirmar}
            rascunho={item.rascunho}
          />
          {!!cuidados.length && <Text style={s.nota}>Recebimento não significa conclusão da tarefa.</Text>}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: formularioAberto }}
            onPress={() => setFormularioAberto((v) => !v)}
            style={s.formToggle}
          >
            <Text style={s.formTexto}>
              {destaque ? 'Ver formulário recebido' : 'Ver formulário completo'}
            </Text>
            <ChevronDown
              color={colors.primary}
              size={16}
              style={formularioAberto && { transform: [{ rotate: '180deg' }] }}
            />
          </Pressable>
          {formularioAberto && (
            <View>
              <Text style={s.meta}>{perfil}</Text>
              {grupos.map((g) => (
                <View key={g.titulo}>
                  <Text style={s.grupo}>{g.titulo}</Text>
                  {g.campos.map(({ campo, rotulo, valor }) => (
                    <View key={campo} style={s.resposta}>
                      <Text style={s.rotulo}>{rotulo}</Text>
                      <Text style={s.valor}>{valor}</Text>
                    </View>
                  ))}
                </View>
              ))}
              {!grupos.length && <Text style={s.meta}>Sem respostas adicionais.</Text>}
            </View>
          )}
          {!!pendencias.length && (
            <View style={s.pendencias}>
              <Text style={s.subtitulo}>Pendências de registros anteriores</Text>
              {pendencias.map((p) => {
                const ok = p.status === STATUS_PENDENCIA.CONCLUIDA;
                const Icone = ok ? CheckSquare : Square;
                return (
                  <View key={p.id} style={s.pendencia}>
                    <Icone size={18} color={ok ? colors.success : colors.warning} />
                    <Text
                      style={[
                        s.resumo,
                        { flex: 1 },
                        ok && { color: colors.muted, textDecorationLine: 'line-through' },
                      ]}
                    >
                      {p.descricao}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
          {item.rascunho === true && (
            <View style={s.acoes}>
              {onEdit && (
                <TouchableOpacity onPress={() => onEdit(item)} style={s.link}>
                  <Text style={s.formTexto}>Editar passagem</Text>
                </TouchableOpacity>
              )}
              {onDelete && (
                <TouchableOpacity onPress={() => onDelete(item)} style={s.link}>
                  <Text style={{ color: colors.danger }}>Arquivar rascunho</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}
const criarEstilos = (c) =>
  StyleSheet.create({
    anterior: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 23,
      overflow: 'hidden',
    },
    topoAnterior: {
      backgroundColor: marca.ameixa,
      paddingHorizontal: 19,
      paddingTop: 18,
      paddingBottom: 15,
      overflow: 'hidden',
    },
    anel: {
      position: 'absolute',
      right: -37,
      top: -33,
      width: 106,
      height: 106,
      borderRadius: 53,
      borderWidth: 1,
      borderColor: '#DDF58C30',
    },
    kicker: {
      color: '#EBDCF2',
      fontFamily: 'Inter_600SemiBold',
      fontSize: 11,
      lineHeight: 26,
      letterSpacing: 1.5,
      marginBottom: 9,
    },
    linhaTitulo: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8,
    },
    tituloAnterior: {
      color: marca.sobreAmeixa,
      fontFamily: 'Inter_600SemiBold',
      fontSize: 22,
      lineHeight: 34,
      letterSpacing: -0.6,
    },
    finalizada: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    finalizadaTexto: { color: marca.lima, fontSize: 11 },
    autoria: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 10 },
    iniciais: {
      height: 25,
      width: 25,
      backgroundColor: '#564160',
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iniciaisTexto: { color: marca.sobreAmeixa, fontSize: 10 },
    autorAnterior: { flex: 1, color: '#EBDCF2', fontSize: 12, lineHeight: 26 },
    corpoAnterior: { padding: 19, paddingVertical: 18 },
    estado: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10 },
    meta: { fontSize: 12, lineHeight: 18, color: c.muted, flexShrink: 1, fontFamily: 'Inter_400Regular' },
    resumo: { color: c.text, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 25 },
    cuidadosTitulo: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 17, marginBottom: 9 },
    subtitulo: { color: c.text, fontSize: 13, fontFamily: 'Inter_600SemiBold', flexShrink: 1 },
    cuidado: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      borderTopWidth: 1,
      borderColor: c.border,
      paddingVertical: 12,
    },
    simbolo: {
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: c.soft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cuidadoNome: {
      color: c.text,
      fontFamily: 'Inter_600SemiBold',
      fontSize: 14,
      lineHeight: 21,
      marginBottom: 3,
    },
    critico: {
      alignSelf: 'flex-start',
      color: c.warning,
      backgroundColor: c.warningBg,
      padding: 4,
      borderRadius: 5,
      fontSize: 11,
      fontFamily: 'Inter_600SemiBold',
      marginBottom: 5,
    },
    confirmar: {
      alignSelf: 'flex-start',
      minHeight: 36,
      justifyContent: 'center',
      backgroundColor: c.soft,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 9,
      marginTop: 8,
    },
    confirmarTexto: { color: c.text, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 26 },
    nota: { color: c.muted, fontSize: 12, lineHeight: 18 },
    formToggle: {
      borderTopWidth: 1,
      borderColor: c.border,
      marginTop: 15,
      paddingVertical: 11,
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    formTexto: {
      color: c.primary,
      fontSize: 13,
      lineHeight: 26,
      fontFamily: 'Inter_600SemiBold',
      flexShrink: 1,
    },
    grupo: { fontSize: 13, fontFamily: 'Inter_600SemiBold', color: c.text, marginTop: 12 },
    resposta: {
      flexDirection: 'row',
      gap: 15,
      borderBottomWidth: 1,
      borderColor: c.border,
      paddingVertical: 7,
    },
    rotulo: { flex: 1, color: c.muted, fontSize: 13, lineHeight: 21 },
    valor: { flex: 1, textAlign: 'right', color: c.text, fontSize: 13, lineHeight: 21 },
    historico: { borderBottomWidth: 1, borderColor: c.border },
    historicoTopo: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, minHeight: 48 },
    historicoData: { color: c.text, fontSize: 13, fontFamily: 'Inter_600SemiBold', marginBottom: 4 },
    corpoHistorico: { paddingBottom: 16 },
    pendencias: { gap: 10, paddingTop: 16 },
    pendencia: { flexDirection: 'row', gap: 8 },
    acoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
    link: { minHeight: 44, justifyContent: 'center' },
    aviso: { backgroundColor: c.warningBg, borderRadius: 12, padding: 14, gap: 4, marginBottom: 12 },
    avisoTitulo: { color: c.warning, fontSize: 14, fontFamily: 'Inter_600SemiBold' },
    avisoTexto: { color: c.warning, fontSize: 12, lineHeight: 19 },
  });
