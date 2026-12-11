import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTema } from '../context/TemaContext';
import { fontes } from '../theme.js';
import { Monograma } from './Marca';

export default function Abertura({ pronto, onConcluir }) {
  const { tema, colors, movimentoReduzido } = useTema();
  const insets = useSafeAreaInsets();
  const titulo = useRef(new Animated.Value(0)).current;
  const slogan = useRef(new Animated.Value(0)).current;
  const marca = useRef(new Animated.Value(0)).current;
  const pulso = useRef(new Animated.Value(1)).current;
  const opacidade = useRef(new Animated.Value(1)).current;
  const [apresentada, setApresentada] = useState(false);

  useEffect(() => {
    if (!tema || movimentoReduzido === null) return;
    if (movimentoReduzido) {
      titulo.setValue(1);
      slogan.setValue(1);
      marca.setValue(1);
      pulso.setValue(1);
      setApresentada(true);
      return;
    }

    const animacao = Animated.parallel([
      Animated.timing(marca, { toValue: 1, duration: 900, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }),
      Animated.sequence([
        Animated.timing(pulso, { toValue: 1.08, duration: 850, useNativeDriver: true }),
        Animated.timing(pulso, { toValue: 1, duration: 850, useNativeDriver: true }),
      ]),
      Animated.timing(titulo, { toValue: 1, delay: 500, duration: 600, useNativeDriver: true }),
      Animated.timing(slogan, { toValue: 1, delay: 700, duration: 600, useNativeDriver: true }),
      Animated.delay(2100),
    ]);
    animacao.start(({ finished }) => { if (finished) setApresentada(true); });
    return () => animacao.stop();
  }, [marca, movimentoReduzido, pulso, slogan, tema, titulo]);

  useEffect(() => {
    if (!pronto || !apresentada) return;
    if (movimentoReduzido) {
      onConcluir();
      return;
    }
    const saida = Animated.timing(opacidade, { toValue: 0, duration: 400, useNativeDriver: true });
    saida.start(({ finished }) => { if (finished) onConcluir(); });
    return () => saida.stop();
  }, [apresentada, movimentoReduzido, onConcluir, opacidade, pronto]);

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <Animated.View
        accessible
        accessibilityLabel="PassaPlantão. Comunicação que cuida."
        style={[styles.conteudo, {
          backgroundColor: colors.splashBg,
          opacity: opacidade,
          transform: [{ scale: opacidade.interpolate({ inputRange: [0, 1], outputRange: [1.035, 1] }) }],
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 24,
        }]}
      >
        <Animated.View style={{ transform: [{ scale: pulso }] }}>
          <Monograma cor={colors.splashLogo} tamanho={96} progresso={marca} />
        </Animated.View>
        <Animated.Text style={[styles.titulo, { color: colors.splashText, ...estiloEntrada(titulo) }]}>passaplantão</Animated.Text>
        <Animated.Text style={[styles.slogan, { color: colors.splashMuted, ...estiloEntrada(slogan) }]}>Comunicação que cuida.</Animated.Text>
        <Text style={[styles.rodape, { color: colors.splashMuted, bottom: insets.bottom + 32 }]}>O CUIDADO CONTINUA</Text>
      </Animated.View>
    </View>
  );
}

function estiloEntrada(progresso) {
  return {
    opacity: progresso,
    transform: [{ translateY: progresso.interpolate({ inputRange: [0, 1], outputRange: [9, 0] }) }],
  };
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  conteudo: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  titulo: { marginTop: 24, fontFamily: fontes.bold, fontSize: 33, letterSpacing: -1.2, textAlign: 'center' },
  slogan: { marginTop: 10, fontFamily: fontes.regular, fontSize: 14, textAlign: 'center' },
  rodape: { position: 'absolute', fontFamily: fontes.semibold, fontSize: 12, letterSpacing: 2, textAlign: 'center' },
});
