import { View } from 'react-native';
import Marca from './Marca';
import AvatarPerfil from './AvatarPerfil';

export default function CabecalhoApp({ navigation }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingTop: 10,
        paddingBottom: 17,
      }}
    >
      <Marca />
      <AvatarPerfil onPress={() => navigation.navigate('Perfil')} />
    </View>
  );
}
