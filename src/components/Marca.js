import { Animated, StyleSheet, Text, View } from 'react-native';
import { useTema } from '../context/TemaContext';
import { fontes } from '../theme.js';

export function Monograma({ cor, tamanho = 32, progresso }) {
  return (
    <View accessible={false} importantForAccessibility="no" style={{ width: tamanho, height: tamanho }}>
      {[false, true].map((direita) => {
        const giro = direita ? '205deg' : '25deg';
        return (
          <Animated.View
            key={giro}
            style={{
              position: 'absolute',
              left: tamanho * (direita ? 0.47 : 0.035),
              top: direita ? tamanho * 0.23 : 0,
              width: tamanho * 0.47,
              height: tamanho * 0.77,
              borderWidth: tamanho * 0.14,
              borderColor: cor,
              borderRadius: tamanho * 0.3,
              borderBottomLeftRadius: tamanho * 0.075,
              opacity: progresso ?? 1,
              transform: [
                { translateX: progresso?.interpolate({ inputRange: [0, 1], outputRange: [direita ? 30 : -30, 0] }) ?? 0 },
                { rotate: progresso?.interpolate({ inputRange: [0, 1], outputRange: [direita ? '260deg' : '-30deg', giro] }) ?? giro },
              ],
            }}
          />
        );
      })}
    </View>
  );
}

export default function Marca() {
  const { colors } = useTema();
  return (
    <View style={styles.marca}>
      <Monograma cor={colors.primary} />
      <Text style={[styles.nome, { color: colors.text }]} accessibilityLabel="PassaPlantão">passaplantão</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  marca: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  nome: { fontFamily: fontes.bold, fontSize: 17, letterSpacing: -0.6 },
});
