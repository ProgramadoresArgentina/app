import { useEffect } from 'react';
import { LogBox, Platform } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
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

import { preloadCoin } from '@/components/CoinLoader';
import { queryClient, queryKeys } from '@/lib/queryClient';
import { registerForPushNotifications, setupNotificationHandlers } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { useNotificationsRealtime } from '@/features/notifications/hooks';
import { useTheme } from '@/theme';
import type { Profile } from '@/lib/types';

SplashScreen.preventAutoHideAsync();

function AuthGate({ children }: { children: React.ReactNode }) {
  const { session, profile, loading, setSession, setProfile, setLoading } = useSession();
  const segments = useSegments();
  const router = useRouter();

  useNotificationsRealtime();

  // Handler de notificaciones: una sola vez al arrancar.
  useEffect(() => {
    return setupNotificationHandlers(router);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      setSession(newSession);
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
    });
    return () => sub.subscription.unsubscribe();
  }, [setLoading, setProfile, setSession]);

  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === '(auth)';
    const inOnboarding = segments[0] === 'onboarding';

    if (!session && !inAuth) {
      router.replace('/(auth)/login');
    } else if (session && !profile && !inOnboarding) {
      router.replace('/onboarding');
    } else if (session && profile && (inAuth || inOnboarding)) {
      router.replace('/(tabs)/chats');
    }
  }, [loading, session, profile, segments, router]);

  return <>{children}</>;
}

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

  // Precalentar el cache de la moneda de loading apenas arranca la app.
  useEffect(() => {
    preloadCoin();
  }, []);

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync();
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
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
            <Stack.Screen name="onboarding" options={{ headerShown: false, title: '' }} />
            <Stack.Screen name="chat/[id]/index" options={{ headerShown: false, title: '' }} />
          </Stack>
        </AuthGate>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
