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
                {
                  translateX:
                    progresso?.interpolate({ inputRange: [0, 1], outputRange: [direita ? 30 : -30, 0] }) ?? 0,
                },
                {
                  rotate:
                    progresso?.interpolate({
                      inputRange: [0, 1],
                      outputRange: [direita ? '260deg' : '-30deg', giro],
                    }) ?? giro,
                },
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
      <View accessible={false} importantForAccessibility="no" style={{ width: 44, height: 38, flexShrink: 0 }}>
        {[false, true].map((direita) => (
          <View
            key={String(direita)}
            style={{
              position: 'absolute',
              width: 22,
              height: 32,
              borderWidth: 4,
              borderColor: colors.primary,
              borderRadius: 10,
              borderBottomLeftRadius: 3,
              left: direita ? 13 : 0,
              top: direita ? 6 : 0,
              transform: [{ rotate: direita ? '205deg' : '25deg' }],
            }}
          />
        ))}
      </View>
      <Text style={[styles.nome, { color: colors.text }]} accessibilityLabel="PassaPlantão">
        passaplantão
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  marca: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 },
  nome: { fontFamily: fontes.bold, fontSize: 16, letterSpacing: -0.6, flexShrink: 1 },
});
