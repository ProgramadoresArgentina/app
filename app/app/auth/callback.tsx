import { Redirect } from 'expo-router';

/**
 * Destino del redirect de OAuth (Google). En Android el deep link
 * `.../auth/callback?code=...` también llega a expo-router: el canje del code
 * lo hace lib/googleAuth.ts, acá solo volvemos al flujo de auth y el AuthGate
 * de app/_layout.tsx manda a chats cuando la sesión está lista (el perfil se crea solo).
 */
export default function AuthCallback() {
  return <Redirect href="/(auth)/login" />;
}
