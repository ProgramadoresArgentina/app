/**
 * Empleos: publicaciones que llegan por la API post-job como mensaje único
 * (descripción + link juntos). "Para vos" muestra los que encajaron con tu
 * perfil (match por teléfono, con push dirigido).
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';

import { Body, Centered, ErrorBanner } from '@/components/ui';
import { CoinLoader } from '@/components/CoinLoader';
import { PixelTag } from '@/components/Badge';
import { HeaderActionButton, PageHeader } from '@/components/PageHeader';
import { GlobalHeaderActions } from '@/components/GlobalHeaderActions';
import { SegmentedControl } from '@/components/SegmentedControl';
import { fonts, softUI, spacing, tabAccentColors, useTheme } from '@/theme';
import { useJobPosts, useMyJobMatches, type JobPost } from '@/features/jobs/hooks';

type JobsFilter = 'all' | 'match';

/** Texto del empleo con URLs tapeables en lima (descripción + link juntos). */
function JobMessage({ message }: { message: string }) {
  const t = useTheme();
  const segments = useMemo(() => {
    const re = /https?:\/\/[^\s<>"']+/gi;
    const result: { text: string; url: boolean }[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(message)) !== null) {
      if (m.index > last) result.push({ text: message.slice(last, m.index), url: false });
      result.push({ text: m[0], url: true });
      last = m.index + m[0].length;
    }
    if (last < message.length) result.push({ text: message.slice(last), url: false });
    return result;
  }, [message]);

  return (
    <Text style={{ fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: t.colors.text }}>
      {segments.map((seg, i) =>
        seg.url ? (
          <Text
            key={i}
            style={{ color: softUI.accent, fontFamily: fonts.bodyMedium }}
            onPress={() => void Linking.openURL(seg.text)}
          >
            {seg.text}
          </Text>
        ) : (
          seg.text
        )
      )}
    </Text>
  );
}

function JobPostCard({ job, matched }: { job: JobPost; matched: boolean }) {
  const t = useTheme();
  const age = formatDistanceToNow(new Date(job.created_at), { addSuffix: true, locale: es });
  return (
    <View
      style={{
        backgroundColor: t.colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: matched ? `${softUI.accent}55` : softUI.borderSoft,
        padding: spacing(4),
        gap: spacing(2.5),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
        <Ionicons name="briefcase" size={14} color={softUI.accent} />
        <Body muted style={{ fontSize: 12.5, flex: 1 }}>{age}</Body>
        {matched ? <PixelTag label="Match" /> : null}
      </View>
      <JobMessage message={job.message} />
    </View>
  );
}

export default function JobsScreen() {
  const t = useTheme();
  const router = useRouter();
  const [filter, setFilter] = useState<JobsFilter>('all');

  const posts = useJobPosts();
  const matches = useMyJobMatches();
  const matchedIds = matches.data ?? new Set<string>();

  const allItems = useMemo(
    () => posts.data?.pages.flatMap((p) => p.items) ?? [],
    [posts.data]
  );
  const items = filter === 'match' ? allItems.filter((j) => matchedIds.has(j.id)) : allItems;

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <PageHeader
        title="Empleos"
        accentColor={tabAccentColors.jobs}
        rightActions={
          <>
            <HeaderActionButton
              icon="settings-outline"
              label="Configurar"
              accessibilityLabel="Configurar búsqueda laboral"
              onPress={() => router.push('/job/skills')}
            />
            <GlobalHeaderActions />
          </>
        }
      />

      {posts.isError ? (
        <ErrorBanner
          message="No pudimos cargar los empleos."
          onRetry={() => void posts.refetch()}
        />
      ) : null}

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: spacing(4), gap: spacing(3), paddingBottom: spacing(20) }}
        ListHeaderComponent={
          <SegmentedControl<JobsFilter>
            value={filter}
            onChange={setFilter}
            style={{ marginBottom: spacing(1) }}
            options={[
              { key: 'all', label: 'Todos' },
              {
                key: 'match',
                label: matchedIds.size > 0 ? `Para vos  ${matchedIds.size}` : 'Para vos',
              },
            ]}
          />
        }
        ListEmptyComponent={
          posts.isLoading ? (
            <Centered>
              <CoinLoader size={90} />
              <Body muted>Cargando empleos…</Body>
            </Centered>
          ) : (
            <Centered>
              <Ionicons name="briefcase-outline" size={44} color={t.colors.textMuted} />
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: t.colors.text }}>
                {filter === 'match' ? 'Sin matches todavía' : 'Sin empleos por ahora'}
              </Text>
              <Body muted style={{ textAlign: 'center' }}>
                {filter === 'match'
                  ? 'Cuando un empleo encaje con tu perfil te va a llegar una notificación y lo vas a ver acá.'
                  : 'Cuando se publique un empleo te va a llegar una notificación.'}
              </Body>
            </Centered>
          )
        }
        onEndReached={() => {
          if (posts.hasNextPage && !posts.isFetchingNextPage) void posts.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          posts.isFetchingNextPage ? (
            <ActivityIndicator color={softUI.accent} style={{ paddingVertical: spacing(4) }} />
          ) : null
        }
        renderItem={({ item }) => <JobPostCard job={item} matched={matchedIds.has(item.id)} />}
      />
    </View>
  );
}
