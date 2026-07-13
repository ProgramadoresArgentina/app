import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { spacing, useTheme } from '@/theme';
import type { MessageWithMeta } from '@/lib/types';

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥'] as const;

/**
 * Fila de emojis para reaccionar. Toggle: si ya reaccioné con ese emoji,
 * lo quita; si no, lo agrega.
 */
export function ReactionPicker({
  message,
  onDone,
}: {
  message: MessageWithMeta;
  onDone: () => void;
}) {
  const t = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const [busy, setBusy] = useState(false);

  const toggle = async (emoji: string) => {
    if (!userId || busy) return;
    setBusy(true);
    const myReaction = (message.reactions ?? []).find((r) => r.user_id === userId);
    const isThisOne = myReaction?.emoji === emoji;
    try {
      if (myReaction) {
        // Siempre borro la reacción anterior (sea este emoji u otro)
        const { error } = await supabase
          .from('message_reactions')
          .delete()
          .eq('message_id', message.id)
          .eq('user_id', userId);
        if (error) throw new Error(error.message);
      }
      if (!isThisOne) {
        // Si era otro emoji, agrego el nuevo
        const { error } = await supabase
          .from('message_reactions')
          .insert({ message_id: message.id, user_id: userId, emoji });
        if (error) throw new Error(error.message);
      }
      onDone();
    } catch (err) {
      Alert.alert('No se pudo reaccionar', err instanceof Error ? err.message : 'Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: t.colors.surfaceHigh,
        borderRadius: 999,
        paddingHorizontal: spacing(2),
        paddingVertical: spacing(1.5),
        gap: spacing(1),
        alignSelf: 'center',
      }}
    >
      {REACTION_EMOJIS.map((emoji) => {
        const mine = (message.reactions ?? []).some(
          (r) => r.user_id === userId && r.emoji === emoji
        );
        return (
          <Pressable
            key={emoji}
            accessibilityRole="button"
            accessibilityLabel={`Reaccionar con ${emoji}`}
            onPress={() => void toggle(emoji)}
            style={({ pressed }) => ({
              padding: spacing(1.5),
              borderRadius: 999,
              backgroundColor: mine ? `${t.colors.primary}33` : 'transparent',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text style={{ fontSize: 24 }}>{emoji}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
