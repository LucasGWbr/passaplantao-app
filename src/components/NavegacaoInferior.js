import { Pressable, Text, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UsersRound, Building2, UserRound } from 'lucide-react-native';
import { useTema } from '../context/TemaContext';

export default function NavegacaoInferior({ navigation, ativo, setor }) {
  const { colors, estilos: s } = useTema(estilos);
  const insets = useSafeAreaInsets();
  function abrir(rota) {
    if (rota === 'Pacientes') {
      const ultimoSetor =
        setor ?? [...navigation.getState().routes].reverse().find((r) => r.params?.setor)?.params.setor;
      navigation.navigate(
        ultimoSetor ? 'Pacientes' : 'Setores',
        ultimoSetor ? { setor: ultimoSetor } : undefined,
      );
    } else navigation.navigate(rota);
  }
  return (
    <View style={[s.nav, { paddingBottom: Math.max(insets.bottom, 20) }]}>
      {[
        ['Pacientes', UsersRound],
        ['Setores', Building2],
        ['Perfil', UserRound],
      ].map(([nome, Icone]) => (
        <Pressable
          key={nome}
          accessibilityRole="tab"
          accessibilityState={{ selected: ativo === nome }}
          onPress={() => abrir(nome)}
          style={({ pressed }) => [s.item, ativo === nome && s.ativo, pressed && { opacity: 0.7 }]}
        >
          <Icone size={18} color={ativo === nome ? colors.text : colors.muted} strokeWidth={1.8} />
          <Text style={[s.texto, ativo === nome && { color: colors.text }]}>{nome}</Text>
        </Pressable>
      ))}
    </View>
  );
}
const estilos = (c) =>
  StyleSheet.create({
    nav: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      gap: 4,
      paddingTop: 12,
      paddingHorizontal: 10,
      borderTopWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    item: {
      flexShrink: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
      minHeight: 44,
      padding: 10,
      borderRadius: 14,
    },
    ativo: { backgroundColor: c.soft },
    texto: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 26, color: c.muted },
  });
