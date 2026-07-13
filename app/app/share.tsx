/**
 * Receptor del deep link paapp://share?text=…
 * Permite reenviar el texto recibido a cualquier chat del usuario.
 *
 * Nota: el share-sheet nativo del sistema requiere expo-share-intent y un
 * dev build; este receptor cubre el flujo vía deep link.
 */
import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, Body, Centered, ErrorBanner, Screen, Title } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/theme';
import { useChats } from '@/features/chat/useChats';
import { sendTextMessage } from '@/lib/sendQueue';
import { errorMessage } from '@/features/community/hooks';
import type { ChatListItem } from '@/lib/types';

function chatTitle(item: ChatListItem): string {
  if (item.conversation.type === 'dm') return item.other_member?.display_name ?? 'Chat directo';
  return item.conversation.title ?? 'Conversación';
}

export default function ShareScreen() {
  const t = useTheme();
  const router = useRouter();
  const { text } = useLocalSearchParams<{ text?: string }>();
  const chats = useChats();
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sharedText = typeof text === 'string' ? text.trim() : '';

  const send = async (conversationId: string) => {
    setError(null);
    setSendingId(conversationId);
    try {
      await sendTextMessage(conversationId, sharedText);
      router.replace(`/chat/${conversationId}`);
    } catch (err) {
      setError(errorMessage(err));
      setSendingId(null);
    }
  };

  if (!sharedText) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Compartir' }} />
        <Centered>
          <Title style={{ fontSize: 20 }}>Nada para compartir</Title>
          <Body muted style={{ textAlign: 'center' }}>
            El enlace de compartir no trajo ningún texto.
          </Body>
        </Centered>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Compartir en un chat' }} />
      <View style={{ padding: spacing(4), gap: spacing(3) }}>
        <View
          style={{
            backgroundColor: t.colors.surfaceHigh,
            borderRadius: 12,
            padding: spacing(3),
          }}
        >
          <Body numberOfLines={4} style={{ fontStyle: 'italic' }}>
            “{sharedText}”
          </Body>
        </View>
        <Body muted>Elegí a qué chat enviarlo:</Body>
      </View>

      {error ? <ErrorBanner message={error} /> : null}

      {chats.isLoading ? (
        <Centered>
          <ActivityIndicator color={t.colors.primary} />
          <Body muted>Cargando tus chats…</Body>
        </Centered>
      ) : chats.isError ? (
        <ErrorBanner
          message={`No pudimos cargar tus chats: ${errorMessage(chats.error)}`}
          onRetry={() => chats.refetch()}
        />
      ) : (
        <FlatList
          data={chats.data ?? []}
          keyExtractor={(item) => item.conversation.id}
          contentContainerStyle={{ paddingHorizontal: spacing(4), paddingBottom: spacing(8) }}
          ListEmptyComponent={
            <Centered>
              <Body muted style={{ textAlign: 'center' }}>
                Todavía no tenés chats. Uníte a un espacio o empezá una conversación primero.
              </Body>
            </Centered>
          }
          renderItem={({ item }) => {
            const id = item.conversation.id;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Enviar a ${chatTitle(item)}`}
                disabled={sendingId !== null}
                onPress={() => send(id)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing(3),
                  paddingVertical: spacing(3),
                  borderBottomWidth: 1,
                  borderBottomColor: t.colors.border,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Avatar name={chatTitle(item)} size={44} />
                <View style={{ flex: 1 }}>
                  <Body style={{ fontFamily: fonts.bodyMedium }} numberOfLines={1}>
                    {chatTitle(item)}
                  </Body>
                  {item.conversation.type !== 'dm' ? (
                    <Body muted style={{ fontSize: 13 }}>
                      {item.conversation.type === 'topic_space' ? 'Espacio' : 'Grupo'}
                    </Body>
                  ) : null}
                </View>
                {sendingId === id ? <ActivityIndicator color={t.colors.primary} /> : null}
              </Pressable>
            );
          }}
        />
      )}
    </Screen>
  );
}
