import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useTema } from '../context/TemaContext';

export default function AvatarPerfil({ onPress, grande = false }) {
  const { colors } = useTema();
  const { profissional } = useAuth();
  const iniciais = profissional?.nome
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('');
  const tamanho = grande ? 63 : 40;
  const avatar = (
    <View style={[styles.circulo, { width: tamanho, height: tamanho, backgroundColor: colors.soft }]}>
      {iniciais ? (
        <Text style={{ color: colors.text, fontFamily: 'Inter_600SemiBold', fontSize: grande ? 20 : 12 }}>
          {iniciais}
        </Text>
      ) : (
        <View
          style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: colors.primary }}
        />
      )}
    </View>
  );
  if (!onPress) return avatar;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Abrir meu perfil"
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressionado}
    >
      {avatar}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circulo: { borderRadius: 99, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pressionado: { opacity: 0.75 },
});
