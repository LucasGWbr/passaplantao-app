import { Pressable, StyleSheet, View } from 'react-native';
import { useTema } from '../context/TemaContext';

export default function AvatarPerfil({ onPress, grande = false }) {
  const { colors } = useTema();
  const tamanho = grande ? 68 : 44;
  const avatar = (
    <View style={[styles.circulo, { width: tamanho, height: tamanho, backgroundColor: colors.soft }]}>
      <View style={{ width: tamanho * 0.23, height: tamanho * 0.23, borderRadius: tamanho, backgroundColor: colors.primary }} />
      <View style={{ width: tamanho * 0.44, height: tamanho * 0.23, borderRadius: tamanho, backgroundColor: colors.primary }} />
    </View>
  );
  if (!onPress) return avatar;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Abrir meu perfil" onPress={onPress}
      style={({ pressed }) => pressed && styles.pressionado}>
      {avatar}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circulo: { borderRadius: 99, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pressionado: { opacity: 0.75 },
});
