import { Redirect } from 'expo-router';

export default function Index() {
  // El AuthGate del layout raíz redirige según sesión/perfil.
  return <Redirect href="/(tabs)/chats" />;
}
