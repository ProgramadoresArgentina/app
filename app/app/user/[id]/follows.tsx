/**
 * Seguidores / Siguiendo de un usuario: pestañas arriba, lista con scroll
 * infinito (avatar, nombre, @usuario · rol) y botón Seguir en cada fila.
 * Se abre tocando los contadores del perfil (?tab=followers|following).
 */
import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader } from '@/components/PageHeader';
import { ListSkeleton } from '@/components/Skeletons';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { usePublicProfile } from '@/features/community/hooks';
import { useFollowingIds, useFollowList, useProfileCounts, useToggleFollow, type FollowListUser } from '@/features/social/hooks';
import { useSession } from '@/stores/session';
import { fonts, softUI, spacing } from '@/theme';

type Tab = 'followers' | 'following';

function FollowRow({ user, me, followed }: { user: FollowListUser; me: string | undefined; followed: boolean }) {
  const router = useRouter();
  const toggle = useToggleFollow();
  const sub = [`@${user.username}`, user.tech_stack?.[0]].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ver perfil de ${user.display_name}`}
      onPress={() => router.push(`/user/${user.id}`)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: softUI.bgCard }]}
    >
      <KeyAvatar name={user.display_name} avatarKey={user.avatar_key} size={48} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.name} numberOfLines={1}>
          {user.display_name}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {user.id !== me ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={followed ? `Dejar de seguir a ${user.display_name}` : `Seguir a ${user.display_name}`}
          onPress={() => toggle.mutate({ userId: user.id, follow: !followed })}
          hitSlop={4}
          style={[styles.btn, followed ? styles.btnOn : styles.btnOff]}
        >
          <Text style={[styles.btnText, !followed && { color: softUI.bgMain }]}>{followed ? 'Siguiendo' : 'Seguir'}</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export default function FollowsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(initialTab === 'following' ? 'following' : 'followers');
  const me = useSession((s) => s.session?.user.id);
  const profile = usePublicProfile(id);
  const counts = useProfileCounts(id);
  const list = useFollowList(id, tab);
  const myFollowing = useFollowingIds();
  const followedSet = new Set(myFollowing.data ?? []);
  const data = (list.data?.pages ?? []).flat();
  const isMe = id === me;

  const tabs: { key: Tab; label: string; n?: number }[] = [
    { key: 'followers', label: 'Seguidores', n: counts.data?.followers },
    { key: 'following', label: 'Siguiendo', n: counts.data?.following },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />
      <PageHeader title={profile.data?.display_name ?? ''} onBack={() => router.back()} />

      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((t) => {
          const sel = t.key === tab;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              onPress={() => setTab(t.key)}
              style={[styles.tab, sel && styles.tabOn]}
            >
              <Text style={[styles.tabText, sel && styles.tabTextOn]}>
                {t.n !== undefined ? `${t.n} ` : ''}
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={data}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing(8) }}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        renderItem={({ item }) => <FollowRow user={item} me={me} followed={followedSet.has(item.id)} />}
        ListEmptyComponent={
          list.isLoading ? (
            <ListSkeleton rows={8} avatar={48} />
          ) : (
            <Text style={styles.empty}>
              {tab === 'followers'
                ? isMe
                  ? 'Todavía no te sigue nadie. Publicá y comentá para que te conozcan.'
                  : 'Todavía no tiene seguidores.'
                : isMe
                  ? 'Todavía no seguís a nadie.'
                  : 'Todavía no sigue a nadie.'}
            </Text>
          )
        }
        ListFooterComponent={
          list.isFetchingNextPage ? <ActivityIndicator color={softUI.textSecondary} style={{ marginVertical: spacing(4) }} /> : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    gap: spacing(2),
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(3),
  },
  tab: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: {
    backgroundColor: softUI.accent,
  },
  tabText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
  tabTextOn: {
    fontFamily: fonts.bodyBold,
    color: softUI.bgMain,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(2.5),
  },
  name: {
    fontFamily: fonts.bodyBold,
    fontSize: 15.5,
    color: softUI.textPrimary,
  },
  sub: {
    fontFamily: fonts.body,
    fontSize: 13.5,
    color: softUI.textSecondary,
    marginTop: 1,
  },
  btn: {
    height: 34,
    minWidth: 92,
    paddingHorizontal: spacing(3.5),
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnOff: {
    backgroundColor: softUI.accent,
  },
  btnOn: {
    backgroundColor: softUI.bgCardHover,
  },
  btnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13.5,
    color: softUI.textPrimary,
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
