/**
 * Sheet para compartir contenido (eventos, perfiles…) en un chat propio:
 * lista de conversaciones con búsqueda; al elegir una envía `body` como
 * mensaje de texto por la cola normal (sendQueue) y cierra.
 * El body incluye un link paapp:// que MessageBubble muestra como
 * "Ver en la app →" (preview navegable).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, View } from 'react-native';

import { Body } from '@/components/ui';
import { BottomSheet } from '@/components/BottomSheet';
import { SearchBar } from '@/components/SearchBar';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { chatTitle } from '@/features/chat/chatList';
import { useChats } from '@/features/chat/useChats';
import { sendTextMessage } from '@/lib/sendQueue';
import { fonts, softUI, spacing } from '@/theme';
import type { ChatListItem } from '@/lib/types';

/** Mensaje al compartir un perfil (propio o ajeno) en un chat. */
export function profileShareBody(p: {
  id: string;
  display_name: string;
  tech_stack?: string[];
  province?: string | null;
}): string {
  const meta = [p.tech_stack?.[0] ?? 'Sin rol', p.province].filter(Boolean).join(' - ');
  return [`👤 ${p.display_name}`, meta, `paapp://user/${p.id}`].join('\n');
}

export function ShareToChatSheet({
  visible,
  onClose,
  body,
}: {
  visible: boolean;
  onClose: () => void;
  /** Texto a enviar (incluye el link paapp:// del contenido compartido). */
  body: string;
}) {
  const { data: chats } = useChats();
  const [query, setQuery] = useState('');
  const [sendingId, setSendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setSendingId(null);
    }
  }, [visible]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = chats ?? [];
    return q ? items.filter((c) => chatTitle(c).toLowerCase().includes(q)) : items;
  }, [chats, query]);

  const share = async (item: ChatListItem) => {
    if (sendingId) return;
    setSendingId(item.conversation.id);
    try {
      await sendTextMessage(item.conversation.id, body);
      onClose();
      Alert.alert('Listo', `Compartido en ${chatTitle(item)}.`);
    } catch {
      setSendingId(null);
      Alert.alert('Error', 'No pudimos compartir. Probá de nuevo.');
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Compartir en…"
      panelStyle={{ minHeight: '60%', maxHeight: '85%', paddingBottom: 0 }}
    >
      <SearchBar
        value={query}
        onChangeText={setQuery}
        placeholder="Buscar chat…"
        tone="background"
        style={{ marginHorizontal: spacing(4), marginBottom: spacing(3) }}
      />
      <FlatList
        data={filtered}
        keyExtractor={(c) => c.conversation.id}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        renderItem={({ item }) => {
          const title = chatTitle(item);
          const avatarKey =
            item.conversation.type === 'dm'
              ? item.other_member?.avatar_key
              : item.conversation.avatar_key;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Compartir en ${title}`}
              onPress={() => void share(item)}
              disabled={sendingId !== null}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing(3),
                paddingHorizontal: spacing(4),
                paddingVertical: spacing(2.5),
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <KeyAvatar name={title} avatarKey={avatarKey} size={44} />
              <Body style={{ fontFamily: fonts.bodyMedium, flex: 1 }} numberOfLines={1}>
                {title}
              </Body>
              {sendingId === item.conversation.id ? (
                <ActivityIndicator color={softUI.accent} />
              ) : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={{ padding: spacing(6), alignItems: 'center' }}>
            <Body muted style={{ textAlign: 'center' }}>
              {query ? 'Sin resultados.' : 'Todavía no tenés chats para compartir.'}
            </Body>
          </View>
        }
        contentContainerStyle={{ paddingBottom: 40 }}
      />
    </BottomSheet>
  );
}
