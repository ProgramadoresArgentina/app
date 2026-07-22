/**
 * Tab Posts: feed editorial tipo Medium, más recientes primero, infinite
 * scroll, agrupado por día (Hoy / Ayer / Lunes / fecha) igual que los
 * separadores de día del chat. Solo admins ven el botón de crear.
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';

import { Body, Centered, ErrorBanner } from '@/components/ui';
import { CoinLoader } from '@/components/CoinLoader';
import { HeaderActionButton, PageHeader } from '@/components/PageHeader';
import { GlobalHeaderActions } from '@/components/GlobalHeaderActions';
import { SegmentedControl } from '@/components/SegmentedControl';
import { DaySeparator } from '@/features/chat/components/DaySeparator';
import { Ionicons } from '@expo/vector-icons';
import { fonts, softUI, spacing, tabAccentColors, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import { useMediaUrl } from '@/lib/media';
import { useAdminPosts, usePosts, type PostSummary } from '@/features/posts/hooks';

type PostsFilter = 'published' | 'drafts';

type Row =
  | { kind: 'separator'; key: string; dateISO: string }
  | { kind: 'post'; key: string; post: PostSummary };

function localDayKey(dateISO: string): string {
  const d = new Date(dateISO);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function groupIntoRows(items: PostSummary[]): Row[] {
  const rows: Row[] = [];
  let lastDayKey: string | null = null;
  for (const post of items) {
    const dateISO = post.published_at ?? post.created_at;
    const key = localDayKey(dateISO);
    if (key !== lastDayKey) {
      rows.push({ kind: 'separator', key: `sep-${key}`, dateISO });
      lastDayKey = key;
    }
    rows.push({ kind: 'post', key: post.id, post });
  }
  return rows;
}

function PostCard({ post, onPress }: { post: PostSummary; onPress: () => void }) {
  const t = useTheme();
  const cover = useMediaUrl(post.cover_key);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={post.title}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: t.colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: softUI.borderSoft,
        overflow: 'hidden',
        opacity: pressed ? 0.85 : 1,
        marginBottom: spacing(3),
      })}
    >
      {cover.url ? (
        <Image source={{ uri: cover.url }} style={{ width: '100%', height: 150 }} contentFit="cover" />
      ) : null}
      <View style={{ padding: spacing(4), gap: spacing(1.5) }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 17, color: t.colors.text }} numberOfLines={2}>
          {post.title}
        </Text>
        {post.excerpt ? (
          <Body muted numberOfLines={2} style={{ fontSize: 13.5 }}>
            {post.excerpt}
          </Body>
        ) : null}
        {!post.published_at ? (
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 11.5, color: softUI.accent }}>
            BORRADOR
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export default function PostsScreen() {
  const t = useTheme();
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const isAdmin = !!profile?.is_global_admin;
  const [filter, setFilter] = useState<PostsFilter>('published');
  const viewingDrafts = isAdmin && filter === 'drafts';

  const posts = usePosts();
  const adminPosts = useAdminPosts(isAdmin);

  const publishedItems = useMemo(() => posts.data?.pages.flatMap((p) => p.items) ?? [], [posts.data]);
  const draftItems = useMemo(() => (adminPosts.data ?? []).filter((p) => !p.published_at), [adminPosts.data]);
  const items = viewingDrafts ? draftItems : publishedItems;
  const rows = useMemo(() => groupIntoRows(items), [items]);

  const isLoading = viewingDrafts ? adminPosts.isLoading : posts.isLoading;
  const isError = viewingDrafts ? adminPosts.isError : posts.isError;
  const retry = viewingDrafts ? () => void adminPosts.refetch() : () => void posts.refetch();

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <PageHeader
        title="Posts"
        accentColor={tabAccentColors.posts}
        rightActions={
          <>
            {isAdmin ? (
              <HeaderActionButton
                icon="add"
                accessibilityLabel="Escribir un post"
                variant="accent"
                onPress={() => router.push('/post/new')}
              />
            ) : null}
            <GlobalHeaderActions />
          </>
        }
      />

      {isError ? (
        <ErrorBanner message="No pudimos cargar los posts." onRetry={retry} />
      ) : null}

      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={{ padding: spacing(4), paddingBottom: spacing(20) }}
        ListHeaderComponent={
          isAdmin ? (
            <SegmentedControl<PostsFilter>
              value={filter}
              onChange={setFilter}
              style={{ marginBottom: spacing(3) }}
              options={[
                { key: 'published', label: 'Publicados' },
                { key: 'drafts', label: 'Borradores' },
              ]}
            />
          ) : null
        }
        ListEmptyComponent={
          isLoading ? (
            <Centered>
              <CoinLoader size={90} />
              <Body muted>Cargando posts…</Body>
            </Centered>
          ) : (
            <Centered>
              <Ionicons name="newspaper-outline" size={44} color={t.colors.textMuted} />
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: t.colors.text }}>
                {viewingDrafts ? 'Sin borradores' : 'Todavía no hay posts'}
              </Text>
              <Body muted style={{ textAlign: 'center' }}>
                {viewingDrafts
                  ? 'Los posts que guardes como borrador van a aparecer acá.'
                  : isAdmin
                    ? 'Escribí el primero con el botón de arriba.'
                    : 'Cuando se publique un artículo lo vas a ver acá.'}
              </Body>
            </Centered>
          )
        }
        onEndReached={() => {
          if (!viewingDrafts && posts.hasNextPage && !posts.isFetchingNextPage) void posts.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          !viewingDrafts && posts.isFetchingNextPage ? (
            <ActivityIndicator color={softUI.accent} style={{ paddingVertical: spacing(4) }} />
          ) : null
        }
        renderItem={({ item: row }) =>
          row.kind === 'separator' ? (
            <DaySeparator dateISO={row.dateISO} />
          ) : (
            <PostCard post={row.post} onPress={() => router.push({ pathname: '/post/[id]', params: { id: row.post.id } })} />
          )
        }
      />
    </View>
  );
}
