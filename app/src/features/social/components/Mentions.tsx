/**
 * Menciones con @ en posts y comentarios del Muro.
 *
 * - useMentionQuery(text, cursor): si justo antes del cursor hay "@algo",
 *   devuelve { query, start } para mostrar sugerencias.
 * - <MentionSuggestions query onPick />: lista de personas (RPC
 *   mention_candidates: excluye bloqueos en ambos sentidos).
 * - insertMention(text, start, cursor, username): reemplaza "@alg" por
 *   "@usuario ".
 * La notificación "te mencionó" la genera la base (trigger) al publicar.
 */
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { supabase } from '@/lib/supabase';
import { fonts, softUI, spacing } from '@/theme';

export interface MentionCandidate {
  id: string;
  username: string;
  display_name: string;
  avatar_key: string | null;
}

export function useMentionQuery(text: string, cursor: number | null): { query: string; start: number } | null {
  const upto = text.slice(0, cursor ?? text.length);
  const m = /(^|[^A-Za-z0-9_.])@([A-Za-z0-9_.]{0,30})$/.exec(upto);
  if (!m) return null;
  return { query: m[2] ?? '', start: upto.length - (m[2] ?? '').length - 1 };
}

export function insertMention(text: string, start: number, cursor: number | null, username: string): string {
  const end = cursor ?? text.length;
  return `${text.slice(0, start)}@${username} ${text.slice(end).replace(/^\s+/, '')}`;
}

export function MentionSuggestions({
  query,
  onPick,
}: {
  query: string;
  onPick: (c: MentionCandidate) => void;
}) {
  const q = useQuery({
    queryKey: ['mention_candidates', query],
    queryFn: async (): Promise<MentionCandidate[]> => {
      const { data, error } = await supabase.rpc('mention_candidates', { p_query: query });
      if (error) throw new Error(error.message);
      return (data ?? []) as MentionCandidate[];
    },
    staleTime: 30_000,
  });

  if (q.isLoading) {
    return (
      <View style={styles.box}>
        <ActivityIndicator color={softUI.textSecondary} style={{ padding: spacing(3) }} />
      </View>
    );
  }
  const list = q.data ?? [];
  if (list.length === 0) {
    return (
      <View style={styles.box}>
        <Text style={styles.empty}>{query ? `Nadie con "@${query}"` : 'Escribí un nombre para mencionar'}</Text>
      </View>
    );
  }
  return (
    <View style={styles.box}>
      {list.map((c) => (
        <Pressable
          key={c.id}
          accessibilityRole="button"
          accessibilityLabel={`Mencionar a ${c.display_name}`}
          onPress={() => onPick(c)}
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
        >
          <KeyAvatar name={c.display_name} avatarKey={c.avatar_key} size={30} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{c.display_name}</Text>
            <Text style={styles.user} numberOfLines={1}>@{c.username}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: softUI.bgCardHover,
    borderRadius: 16,
    paddingVertical: spacing(1),
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(2),
  },
  name: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  user: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  empty: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
    padding: spacing(3),
  },
});
