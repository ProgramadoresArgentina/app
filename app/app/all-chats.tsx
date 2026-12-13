/**
 * Todos los chats como pantalla apilada (links viejos a /all-chats). Es la
 * misma vista que la pestaña Chats, con botón de volver.
 */
import React from 'react';
import { Stack, useRouter } from 'expo-router';

import { ChatsInbox } from '@/features/chat/components/ChatsInbox';

export default function AllChatsScreen() {
  const router = useRouter();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ChatsInbox onBack={() => router.back()} />
    </>
  );
}
