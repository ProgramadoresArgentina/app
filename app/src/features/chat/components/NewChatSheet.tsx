/**
 * Sheet de nuevo chat: búsqueda de usuarios, lista paginada de la
 * comunidad y atajo para crear grupo. Al elegir un usuario crea (o
 * reutiliza) el DM y navega al chat.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { Body } from '@/components/ui';
import { BottomSheet } from '@/components/BottomSheet';
import { SearchBar } from '@/components/SearchBar';
import { UserRow } from '@/features/community/components/UserRow';
import { useCommunityUsers, type CommunityUser } from '@/features/community/useCommunityUsers';
import { queryClient, queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';

export function NewChatSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const t = useTheme();
  const router = useRouter();
  const isSubscriber = useSession((s) => s.profile?.is_subscriber ?? false);
  const { query, setQuery, users, isSearch, searching, loading, loadMore } =
    useCommunityUsers(visible);
  const [creatingId, setCreatingId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) setCreatingId(null);
  }, [visible]);

  const handlePickUser = async (candidate: CommunityUser) => {
    if (creatingId) return;
    setCreatingId(candidate.id);
    const { data, error } = await supabase.rpc('create_dm', {
      p_other_user: candidate.id,
    });
    if (error || !data) {
      setCreatingId(null);
      Alert.alert('Error', error?.message ?? 'No pudimos iniciar la conversación.');
      return;
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
    onClose();
    router.push(`/chat/${data as string}`);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Nuevo chat"
      panelStyle={{ minHeight: '80%', maxHeight: '92%', paddingBottom: 0 }}
    >
      <SearchBar
        value={query}
        onChangeText={setQuery}
        placeholder="Buscá por nombre o @usuario…"
        tone="background"
        style={{ marginHorizontal: spacing(4), marginBottom: spacing(3) }}
      />

      {!isSearch ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Crear grupo"
            accessibilityState={{ disabled: !isSubscriber }}
            accessibilityHint={isSubscriber ? undefined : 'Crear grupos es para suscriptores'}
            disabled={!isSubscriber}
            onPress={() => {
              onClose();
              router.push('/new-group');
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing(3),
              paddingHorizontal: spacing(4),
              paddingVertical: spacing(2.5),
              opacity: !isSubscriber ? 0.45 : pressed ? 0.6 : 1,
            })}
          >
            <View
              style={{
                width: 46,
                height: 46,
                borderRadius: 23,
                backgroundColor: softUI.accent,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="people" size={22} color={softUI.bgMain} />
            </View>
            <View style={{ flex: 1 }}>
              <Body style={{ fontFamily: fonts.bodyMedium, fontSize: 15 }}>Crear grupo</Body>
              <Body muted style={{ fontSize: 13 }}>
                {isSubscriber ? 'Sumá a varios miembros de una' : 'Crear grupos es para suscriptores'}
              </Body>
            </View>
            <Ionicons name="chevron-forward" size={18} color={t.colors.textMuted} />
          </Pressable>

          <Text
            style={{
              fontFamily: fonts.pixel,
              fontSize: 9,
              color: t.colors.textMuted,
              textTransform: 'uppercase',
              letterSpacing: 1,
              paddingHorizontal: spacing(4),
              paddingTop: spacing(2),
              paddingBottom: spacing(1),
            }}
          >
            Comunidad
          </Text>
        </>
      ) : null}

      <FlatList
        data={users}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        onEndReachedThreshold={0.3}
        onEndReached={loadMore}
        renderItem={({ item }) => (
          <UserRow
            user={item}
            busy={creatingId === item.id}
            disabled={creatingId !== null && creatingId !== item.id}
            accessibilityLabel={`Chatear con ${item.display_name}`}
            onPress={() => void handlePickUser(item)}
          />
        )}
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
                  : 'No hay usuarios disponibles.'}
              </Body>
            </View>
          )
        }
        contentContainerStyle={{ paddingBottom: 40 }}
      />
    </BottomSheet>
  );
}
