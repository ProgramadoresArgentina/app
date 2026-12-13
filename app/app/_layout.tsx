import { useEffect, useRef } from 'react';
import { LogBox, Platform } from 'react-native';
import { Stack, usePathname, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';

// react-navigation uses pointerEvents as a View prop; this is deprecated in
// react-native-web but not yet fixed upstream. Suppress until they release a fix.
LogBox.ignoreLogs(['props.pointerEvents is deprecated']);
if (Platform.OS === 'web') {
  const _warn = console.warn.bind(console);
  console.warn = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].includes('pointerEvents is deprecated')) return;
    _warn(...args);
  };
}
import { useFonts } from 'expo-font';
import {
  SpaceGrotesk_500Medium,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import { Inter_400Regular, Inter_500Medium, Inter_700Bold } from '@expo-google-fonts/inter';
import { Silkscreen_400Regular } from '@expo-google-fonts/silkscreen';
import { QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { ToastHost } from '@/components/Toast';
import { PickerLoadingHost } from '@/components/PickerLoading';
import { queryClient, queryKeys } from '@/lib/queryClient';
import { registerForPushNotifications, setupNotificationHandlers } from '@/lib/push';
import { flushOutbox, initSendQueue } from '@/lib/sendQueue';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { useNotificationsRealtime } from '@/features/notifications/hooks';
import { useTheme } from '@/theme';
import type { Profile } from '@/lib/types';

SplashScreen.preventAutoHideAsync();

/** Link a un post abierto sin sesión: se abre recién después de loguearse. */
let pendingDeepLink: string | null = null;

function AuthGate({ children }: { children: React.ReactNode }) {
  const { session, profile, loading, setSession, setProfile, setLoading } = useSession();
  const segments = useSegments();
  const pathname = usePathname();
  const ensuring = useRef(false);
  const router = useRouter();

  useNotificationsRealtime();

  // Handler de notificaciones: una sola vez al arrancar (solo acá: si una
  // pantalla lo reinstala al montarse, el tap se reprocesa en loop).
  useEffect(() => {
    return setupNotificationHandlers(router);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Cola de envío offline: arranca con la app, no con una pestaña puntual
  // (ahora se entra por Chats y el Muro puede no montarse nunca).
  useEffect(() => {
    initSendQueue();
    void flushOutbox();
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session) {
        const { data: p } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', data.session.user.id)
          .maybeSingle();
        setProfile((p as Profile) ?? null);
      }
      setLoading(false);
    });

    // IMPORTANTE: el callback NO puede ser async ni esperar llamadas a supabase.
    // supabase-js lo ejecuta con el lock de auth tomado (al refrescar el token,
    // al canjear el code de OAuth, etc.) y cualquier query adentro espera ese
    // mismo lock → deadlock: todas las requests quedan colgadas para siempre
    // (síntoma: la app se queda cargando). Por eso el trabajo va en un setTimeout.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setTimeout(() => {
        void (async () => {
          if (newSession) {
            const { data: p } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', newSession.user.id)
              .maybeSingle();
            setProfile((p as Profile) ?? null);
            queryClient.invalidateQueries({ queryKey: queryKeys.myProfile });
            // Registrar token push cada vez que hay sesión nueva.
            void registerForPushNotifications();
          } else {
            setProfile(null);
            queryClient.clear();
          }
        })();
      }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [setLoading, setProfile, setSession]);

  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === '(auth)';

    if (!session && !inAuth) {
      // Entraste por un link a un post (compartido) sin sesión: lo guardamos para después del login.
      if (/^\/(wall|user|events)\/[0-9a-f-]{36}$/i.test(pathname)) pendingDeepLink = pathname;
      router.replace('/(auth)/login');
    } else if (session && !profile) {
      // Sin onboarding: el perfil lo crea la base al registrarse; si por algo
      // no está, lo pedimos/creamos acá y seguimos.
      if (ensuring.current) return;
      ensuring.current = true;
      void supabase
        .rpc('ensure_my_profile')
        .then(({ data, error }) => {
          if (!error && data) setProfile(data as Profile);
        })
        .then(() => {
          ensuring.current = false;
        });
    } else if (session && profile && !profile.onboarded_at && segments[0] !== 'welcome') {
      // Primer ingreso: bienvenida (usuario, nombre, rol, provincia).
      router.replace('/welcome');
    } else if (session && profile && inAuth) {
      router.replace('/(tabs)/chats');
      const target = pendingDeepLink;
      pendingDeepLink = null;
      if (target) setTimeout(() => router.push(target as never), 0);
    }
  }, [loading, session, profile, segments, pathname, router]);

  return <>{children}</>;
}

/** Sin animación nativa y con fondo transparente: la anima ExpandFromOrigin. */
const EXPAND_SCREEN_OPTIONS = {
  headerShown: false,
  title: '',
  presentation: 'transparentModal',
  animation: 'none',
  contentStyle: { backgroundColor: 'transparent' },
} as const;

export default function RootLayout() {
  const t = useTheme();
  const [fontsLoaded] = useFonts({
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_700Bold,
    Silkscreen_400Regular,
  });

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync();
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
      <QueryClientProvider client={queryClient}>
        <AuthGate>
          <StatusBar style={t.dark ? 'light' : 'dark'} />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: t.colors.background },
              headerTintColor: t.colors.text,
              headerBackTitle: '',
              contentStyle: { backgroundColor: t.colors.background },
            }}
          >
            <Stack.Screen name="(auth)" options={{ headerShown: false, title: '' }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: '' }} />
            {/* Estas pantallas animan su propia apertura desde lo que tocaste (ExpandFromOrigin). */}
            {/* Chats: entrada nativa deslizando desde la derecha (como "Mensaje" desde un perfil). */}
            <Stack.Screen name="chat/[id]/index" options={{ headerShown: false, title: '' }} />
            {/* Primer mensaje a alguien: header propio (sin el nativo, que mostraba la ruta). */}
            <Stack.Screen name="chat/pending-dm/[userId]" options={{ headerShown: false, title: '' }} />
            <Stack.Screen name="file-viewer" options={{ headerShown: false, title: '' }} />
            <Stack.Screen name="events/[id]" options={EXPAND_SCREEN_OPTIONS} />
            <Stack.Screen name="wall/[id]" options={EXPAND_SCREEN_OPTIONS} />
            <Stack.Screen name="user/[id]" options={EXPAND_SCREEN_OPTIONS} />
          </Stack>
          <PickerLoadingHost />
          <ToastHost />
        </AuthGate>
      </QueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
