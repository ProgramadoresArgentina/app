/**
 * Sheet de acciones sobre un chat (long-press en la lista):
 * silenciar, marcar leído/no leído, fijar (admin) y salir del grupo.
 */
import React, { useState } from 'react';
import { Alert, View } from 'react-native';

import { Body } from '@/components/ui';
import { BottomSheet, SheetAction, SheetDivider } from '@/components/BottomSheet';
import {
  MUTE_OPTIONS,
  PIN_OPTIONS,
  chatTitle,
  isGroupChat,
  isMutedChat,
  isPinnedChat,
} from '@/features/chat/chatList';
import { queryClient, queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { fonts, spacing, useTheme } from '@/theme';
import type { ChatListItem } from '@/lib/types';

export function ChatActionSheet({
  item,
  userId,
  isAdmin,
  onClose,
}: {
  item: ChatListItem;
  userId: string;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const t = useTheme();
  const [mutePicker, setMutePicker] = useState(false);
  const [pinPicker, setPinPicker] = useState(false);
  const [busy, setBusy] = useState(false);

  const isMuted = isMutedChat(item);
  const hasUnread = item.membership.unread_count > 0;
  const isGroup = isGroupChat(item);
  const isPinned = isPinnedChat(item);
  const title = chatTitle(item);
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: queryKeys.chats });

  /** Ejecuta una mutación con estado busy + refresco + cierre. */
  async function run(mutation: () => PromiseLike<unknown>) {
    setBusy(true);
    await mutation();
    invalidate();
    setBusy(false);
    onClose();
  }

  const setPinned = (until: string | null) =>
    run(() => supabase.from('conversations').update({ pinned_until: until }).eq('id', item.conversation.id));

  const setMuted = (until: string | null) =>
    run(() =>
      supabase
        .from('conversation_members')
        .update({ muted_until: until })
        .match({ conversation_id: item.conversation.id, user_id: userId })
    );

  const markRead = () =>
    run(() => supabase.rpc('mark_read', { p_conversation_id: item.conversation.id }));

  const markUnread = () =>
    run(() =>
      supabase
        .from('conversation_members')
        .update({ unread_count: 1 })
        .match({ conversation_id: item.conversation.id, user_id: userId })
    );

  function handleLeaveGroup() {
    onClose();
    Alert.alert('Salir del grupo', `¿Querés salir de "${title}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Salir',
        style: 'destructive',
        onPress: async () => {
          await supabase
            .from('conversation_members')
            .delete()
            .match({ conversation_id: item.conversation.id, user_id: userId });
          invalidate();
        },
      },
    ]);
  }

  const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();

  return (
    <BottomSheet visible onClose={onClose}>
      <Body
        style={{
          fontFamily: fonts.bodyMedium,
          fontSize: 15,
          color: t.colors.textMuted,
          paddingHorizontal: spacing(4),
          paddingBottom: spacing(2),
        }}
      >
        {title}
      </Body>
      <View style={{ height: 1, backgroundColor: t.colors.border, marginBottom: spacing(1) }} />

      {mutePicker ? (
        MUTE_OPTIONS.map((opt) => (
          <SheetAction
            key={opt.label}
            icon="time-outline"
            label={opt.label}
            onPress={() => void setMuted(inMs(opt.ms))}
            disabled={busy}
          />
        ))
      ) : pinPicker ? (
        PIN_OPTIONS.map((opt) => (
          <SheetAction
            key={opt.label}
            icon="time-outline"
            label={opt.label}
            onPress={() => void setPinned(inMs(opt.ms))}
            disabled={busy}
          />
        ))
      ) : (
        <>
          {isMuted ? (
            <SheetAction
              icon="notifications-outline"
              label="Desactivar silencio"
              onPress={() => void setMuted(null)}
              disabled={busy}
            />
          ) : (
            <SheetAction
              icon="notifications-off-outline"
              label="Silenciar"
              onPress={() => setMutePicker(true)}
            />
          )}

          {hasUnread ? (
            <SheetAction
              icon="checkmark-done-outline"
              label="Marcar como leído"
              onPress={() => void markRead()}
              disabled={busy}
            />
          ) : !isGroup ? (
            <SheetAction
              icon="ellipse-outline"
              label="Marcar como no leído"
              onPress={() => void markUnread()}
              disabled={busy}
            />
          ) : null}

          {isAdmin && (
            <SheetAction
              icon={isPinned ? 'pin' : 'pin-outline'}
              label={isPinned ? 'Quitar fijado' : 'Fijar para todos'}
              onPress={() => (isPinned ? void setPinned(null) : setPinPicker(true))}
              disabled={busy}
            />
          )}

          {isGroup && !item.conversation.is_mandatory ? (
            <>
              <SheetDivider />
              <SheetAction
                icon="exit-outline"
                label="Salir del grupo"
                onPress={handleLeaveGroup}
                disabled={busy}
                destructive
              />
            </>
          ) : null}
        </>
      )}
    </BottomSheet>
  );
}
