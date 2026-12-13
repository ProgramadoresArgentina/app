/** Explorar grupos públicos: buscador + lista con Unirme / Pedir unirme. */
import React, { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader } from '@/components/PageHeader';
import { ListSkeleton } from '@/components/Skeletons';
import { PublicGroupRow } from '@/features/chat/components/PublicGroupRow';
import { usePublicGroups } from '@/features/social/discover';
import { fonts, softUI, spacing } from '@/theme';

export default function ExploreGroupsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const groups = usePublicGroups(q);
  const list = (groups.data?.pages ?? []).flat();

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />
      <PageHeader title="Grupos públicos" onBack={() => router.back()} />
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={softUI.textSecondary} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Buscar grupos por tema…"
          placeholderTextColor={softUI.textSecondary}
          selectionColor={softUI.textPrimary}
          style={styles.input}
          accessibilityLabel="Buscar grupos"
        />
      </View>
      <FlatList
        data={list}
        keyExtractor={(g) => g.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing(8) }}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (groups.hasNextPage && !groups.isFetchingNextPage) void groups.fetchNextPage();
        }}
        renderItem={({ item }) => <PublicGroupRow group={item} />}
        ListFooterComponent={
          groups.isFetchingNextPage ? <ActivityIndicator color={softUI.textSecondary} style={{ marginVertical: spacing(4) }} /> : undefined
        }
        ListEmptyComponent={
          groups.isLoading ? (
            <ListSkeleton rows={6} avatar={52} />
          ) : (
            <Text style={styles.empty}>
              {q.trim() ? 'No encontramos grupos con ese nombre.' : 'Todavía no hay grupos públicos.'}
            </Text>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    marginHorizontal: spacing(4),
    marginBottom: spacing(2),
    height: 48,
    paddingHorizontal: spacing(4),
    borderRadius: 24,
    backgroundColor: softUI.bgCard,
  },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 16,
    color: softUI.textPrimary,
    padding: 0,
  },
  empty: {
    textAlign: 'center',
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textSecondary,
    marginTop: spacing(10),
    paddingHorizontal: spacing(8),
  },
});
