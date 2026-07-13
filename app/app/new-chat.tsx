import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { Body, Button, Centered, Input, Screen } from '@/components/ui';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { fonts, spacing } from '@/theme';
import type { Profile } from '@/lib/types';

type Candidate = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key' | 'bio'>;

const PAGE_SIZE = 30;

export default function NewChat() {
  const router = useRouter();
  const qc = useQueryClient();
  const { addTo } = useLocalSearchParams<{ addTo?: string }>();
  const userId = useSession((s) => s.session?.user.id);

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Candidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Browse (sin búsqueda)
  const [allUsers, setAllUsers] = useState<Candidate[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingAll, setLoadingAll] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const fetchingPageRef = useRef<number | null>(null);

  useEffect(() => {
    if (!userId) return;
    if (fetchingPageRef.current === page) return; // ya se está pidiendo esta página
    fetchingPageRef.current = page;
    setLoadingAll(true);
    setBrowseError(null);

    supabase
      .from('profiles')
      .select('id, username, display_name, avatar_key, bio')
      .neq('id', userId)
      .order('display_name')
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)
      .then(({ data, error }) => {
        fetchingPageRef.current = null;
        setLoadingAll(false);
        if (error) {
          setBrowseError('No pudimos cargar los usuarios.');
          return;
        }
        const items = (data ?? []) as Candidate[];
        setAllUsers((prev) => (page === 0 ? items : [...prev, ...items]));
        setHasMore(items.length === PAGE_SIZE);
      });
  }, [userId, page]);

  // Búsqueda con debounce
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const handle = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      const { data, error: err } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_key, bio')
        .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
        .neq('id', userId ?? '')
        .limit(50);
      setSearching(false);
      if (err) { setSearchError('No pudimos buscar. Probá de nuevo.'); return; }
      setSearchResults((data as Candidate[]) ?? []);
    }, 300);
    return () => clearTimeout(handle);
  }, [query, userId]);

  const onPick = async (candidate: Candidate) => {
    if (addTo) {
      const { error: err } = await supabase.rpc('add_members', {
        p_conversation_id: addTo,
        p_member_ids: [candidate.id],
      });
      if (err) { Alert.alert('Error', err.message); return; }
      void qc.invalidateQueries({ queryKey: queryKeys.members(addTo) });
      Alert.alert('Listo', `Agregaste a ${candidate.display_name}.`);
      return;
    }
    const { data, error: err } = await supabase.rpc('create_dm', { p_other_user: candidate.id });
    if (err || !data) {
      Alert.alert('Error', err?.message ?? 'No pudimos iniciar la conversación.');
      return;
    }
    void qc.invalidateQueries({ queryKey: queryKeys.chats });
    router.replace(`/chat/${data as string}`);
  };

  const isSearching = query.trim().length >= 2;
  const listData = isSearching ? searchResults : allUsers;
  const error = isSearching ? searchError : browseError;
  const isLoading = isSearching ? searching : loadingAll;

  const renderItem = ({ item }: { item: Candidate }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Chatear con ${item.display_name}`}
      onPress={() => void onPick(item)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(3),
        paddingVertical: spacing(2.5),
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <KeyAvatar name={item.display_name} avatarKey={item.avatar_key} size={46} />
      <View style={{ flex: 1 }}>
        <Body style={{ fontFamily: fonts.bodyMedium }}>{item.display_name}</Body>
        <Body muted style={{ fontSize: 13 }} numberOfLines={1}>
          {item.bio ?? ''}
        </Body>
      </View>
    </Pressable>
  );

  return (
    <Screen>
      <Stack.Screen options={{ title: addTo ? 'Agregar miembros' : 'Nuevo chat' }} />
      <View style={{ padding: spacing(4), gap: spacing(3), flex: 1 }}>
        <Input
          placeholder="Buscá por nombre…"
          autoCapitalize="none"
          autoFocus
          value={query}
          onChangeText={setQuery}
          error={error ?? undefined}
        />
        {!addTo ? (
          <Button label="Crear grupo" variant="secondary" onPress={() => router.push('/new-group')} />
        ) : null}

        <FlatList
          data={listData}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          renderItem={renderItem}
          onEndReachedThreshold={0.3}
          onEndReached={() => {
            if (!isSearching && hasMore && !loadingAll) {
              setPage((p) => p + 1);
            }
          }}
          ListFooterComponent={
            loadingAll && !isSearching ? (
              <ActivityIndicator style={{ paddingVertical: spacing(3) }} />
            ) : null
          }
          ListEmptyComponent={
            isLoading ? null : (
              <Centered>
                <Body muted style={{ textAlign: 'center' }}>
                  {isSearching
                    ? 'No encontramos a nadie con ese nombre.'
                    : 'No hay usuarios disponibles.'}
                </Body>
              </Centered>
            )
          }
          contentContainerStyle={{ flexGrow: 1 }}
        />
      </View>
    </Screen>
  );
}
