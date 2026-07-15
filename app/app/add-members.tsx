/**
 * Agregar miembros a un grupo: selección múltiple sobre la comunidad
 * (excluye a quienes ya son miembros) y confirmación en un solo paso.
 * Reemplaza al viejo new-chat.tsx (el DM nuevo vive en NewChatSheet).
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';

import { Body } from '@/components/ui';
import { BackButton, PageHeader } from '@/components/PageHeader';
import { SearchBar } from '@/components/SearchBar';
import { SelectedUserChips, UserRow } from '@/features/community/components/UserRow';
import { useCommunityUsers, type CommunityUser } from '@/features/community/useCommunityUsers';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { fonts, softUI, spacing, useTheme } from '@/theme';

export default function AddMembers() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { id: conversationId } = useLocalSearchParams<{ id: string }>();

  const [selected, setSelected] = useState<Map<string, CommunityUser>>(new Map());
  const [memberIds, setMemberIds] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);

  const { query, setQuery, users, isSearch, searching, loading, loadMore } =
    useCommunityUsers(true);

  // Miembros actuales, para no ofrecerlos de nuevo
  useEffect(() => {
    if (!conversationId) return;
    supabase
      .from('conversation_members')
      .select('user_id')
      .eq('conversation_id', conversationId)
      .then(({ data }) => {
        if (data) setMemberIds(new Set(data.map((m) => m.user_id as string)));
      });
  }, [conversationId]);

  const candidates = users.filter((u) => !memberIds.has(u.id));

  const toggle = (candidate: CommunityUser) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(candidate.id)) next.delete(candidate.id);
      else next.set(candidate.id, candidate);
      return next;
    });
  };

  const add = async () => {
    if (!conversationId || selected.size === 0) return;
    setAdding(true);
    const { error } = await supabase.rpc('add_members', {
      p_conversation_id: conversationId,
      p_member_ids: [...selected.keys()],
    });
    setAdding(false);
    if (error) {
      Alert.alert('Error', error.message);
      return;
    }
    void qc.invalidateQueries({ queryKey: queryKeys.members(conversationId) });
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <PageHeader title="Agregar" />
      <BackButton onPress={() => router.back()} bottomOffset={insets.bottom + 86} />

      <FlatList
        data={candidates}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ paddingHorizontal: spacing(4), paddingTop: spacing(4), gap: spacing(3) }}>
            <SelectedUserChips users={[...selected.values()]} onRemove={toggle} />
            <SearchBar value={query} onChangeText={setQuery} placeholder="Buscá gente para sumar…" />
          </View>
        }
        onEndReachedThreshold={0.3}
        onEndReached={loadMore}
        renderItem={({ item }) => {
          const isSelected = selected.has(item.id);
          return (
            <UserRow
              user={item}
              accessibilityLabel={`${isSelected ? 'Quitar' : 'Agregar'} a ${item.display_name}`}
              onPress={() => toggle(item)}
              right={
                <Ionicons
                  name={isSelected ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={isSelected ? softUI.accent : t.colors.textMuted}
                />
              }
            />
          );
        }}
        ListFooterComponent={
          loading && !isSearch ? (
            <ActivityIndicator style={{ paddingVertical: spacing(3) }} color={softUI.accent} />
          ) : null
        }
        ListEmptyComponent={
          loading ? null : (
            <View style={{ padding: spacing(6), alignItems: 'center' }}>
              <Body muted style={{ textAlign: 'center' }}>
                {isSearch
                  ? searching ? 'Buscando…' : 'No encontramos a nadie con ese nombre.'
                  : 'Todos los usuarios ya están en el grupo.'}
              </Body>
            </View>
          )
        }
        contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}
      />

      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: t.colors.background,
          borderTopWidth: 1,
          borderTopColor: softUI.borderSoft,
          paddingHorizontal: spacing(4),
          paddingTop: spacing(3),
          paddingBottom: insets.bottom + spacing(3),
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Agregar seleccionados"
          onPress={() => void add()}
          disabled={adding || selected.size === 0}
          style={({ pressed }) => ({
            backgroundColor: softUI.accent,
            borderRadius: 12,
            minHeight: 50,
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: spacing(2),
            opacity: selected.size === 0 ? 0.4 : adding ? 0.7 : pressed ? 0.85 : 1,
          })}
        >
          {adding ? (
            <ActivityIndicator color={softUI.bgMain} />
          ) : (
            <>
              <Ionicons name="person-add" size={16} color={softUI.bgMain} />
              <Text
                style={{
                  fontFamily: fonts.pixel,
                  fontSize: 12,
                  letterSpacing: 0.5,
                  textTransform: 'uppercase',
                  color: softUI.bgMain,
                }}
              >
                {selected.size > 0 ? `Agregar (${selected.size})` : 'Agregar'}
              </Text>
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}
