import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from './supabase';

// En web cierra el popup de OAuth al volver; en native no hace nada.
WebBrowser.maybeCompleteAuthSession();

/**
 * Login con Google vía el provider OAuth de Supabase.
 *
 * Funciona en Expo Go (no usa módulos nativos de Google): abre el consent de
 * Google en un auth session del sistema y Supabase redirige de vuelta a la app.
 *
 * El redirect es SIEMPRE `paapp://auth/callback` (no Linking.createURL): en
 * Expo Go eso daría `exp://<ip-lan>:8081/...` y Supabase rechaza redirects
 * cuyo host es una IP (cae al Site URL → "Safari no puede conectarse").
 * En iOS el auth session intercepta `paapp://` aunque corra en Expo Go; en un
 * build el scheme está registrado. En Android + Expo Go no vuelve a la app:
 * ahí probar con `expo start --tunnel` o con un build.
 * Tiene que estar en Supabase → Auth → URL Configuration → Redirect URLs.
 *
 * Al crear la sesión, el onAuthStateChange de app/_layout.tsx se encarga de
 * redirigir a chats.
 *
 * @returns 'ok' si quedó logueado, 'cancel' si el usuario cerró el navegador.
 */
export async function signInWithGoogle(): Promise<'ok' | 'cancel'> {
  const scheme = Constants.expoConfig?.scheme;
  const redirectTo = `${(Array.isArray(scheme) ? scheme[0] : scheme) ?? 'paapp'}://auth/callback`;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      // Siempre mostrar el selector de cuentas (si no, entra directo con la última).
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return 'cancel';

  const url = new URL(result.url);
  // Supabase puede devolver los params en la query (PKCE) o en el fragment (errores).
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const param = (k: string) => url.searchParams.get(k) ?? hash.get(k);

  const errorDescription = param('error_description') ?? param('error');
  if (errorDescription) throw new Error(errorDescription);

  const code = param('code');
  if (code) {
    const { error: exError } = await supabase.auth.exchangeCodeForSession(code);
    if (exError) throw exError;
    return 'ok';
  }

  // Fallback por si el proyecto respondiera con flujo implícito.
  const access_token = param('access_token');
  const refresh_token = param('refresh_token');
  if (access_token && refresh_token) {
    const { error: sError } = await supabase.auth.setSession({ access_token, refresh_token });
    if (sError) throw sError;
    return 'ok';
  }

  throw new Error('Google no devolvió una sesión válida.');
}
