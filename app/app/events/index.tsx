/**
 * Ruta pusheada de Eventos (deep links: paapp://events, push de recordatorio,
 * "Ver eventos →" al compartir). El contenido vive en EventsScreen, compartido
 * con el tab principal en app/(tabs)/events.tsx.
 */
import React from 'react';
import { Stack, useRouter } from 'expo-router';
import { EventsScreen } from '@/features/events/components/EventsScreen';

export default function EventsRoute() {
  const router = useRouter();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <EventsScreen onBack={() => router.back()} />
    </>
  );
}
