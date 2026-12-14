import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTema } from '../context/TemaContext';
import { fontes, radius } from '../theme.js';

const opcoes = [['branco', 'Branco'], ['escuro', 'Escuro']];

export default function SeletorTema() {
  const { tema, colors, escolherTema } = useTema();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Tema do aplicativo" style={[styles.grupo, { backgroundColor: colors.soft }]}>
      {opcoes.map(([valor, rotulo]) => {
        const checked = tema === valor;
        return (
          <Pressable
            key={valor}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            onPress={() => escolherTema(valor)}
            style={({ pressed }) => [
              styles.opcao,
              checked && { backgroundColor: colors.text },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Text style={[styles.rotulo, { color: checked ? colors.bg : colors.muted }]}>{rotulo}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grupo: { alignSelf: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: radius.md },
  opcao: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm },
  rotulo: { fontFamily: fontes.semibold, fontSize: 13 },
});
