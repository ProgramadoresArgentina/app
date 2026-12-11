/**
 * Trabajos: card de Matchar (la búsqueda laboral vive en matchar.com.ar) y
 * debajo las ofertas que llegan por la API post-job como mensaje único
 * (descripción + link): título, descripción expandible, dominio y CTA.
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDistanceToNowStrict } from 'date-fns';
import { es } from 'date-fns/locale';

import { Skeleton } from '@/components/Effects';
import { TAB_BAR_SPACE } from '@/components/FloatingTabBar';
import { fonts, palette, softUI, spacing } from '@/theme';
import { useJobPosts, type JobPost } from '@/features/jobs/hooks';

const MATCHAR_URL = 'https://matchar.com.ar';
const MATCHAR_LOGO = require('../../assets/matchar-logo.png');

const URL_RE = /https?:\/\/[^\s<>"']+/i;

function parseJob(message: string) {
  const url = URL_RE.exec(message)?.[0] ?? null;
  const clean = message.replace(new RegExp(URL_RE.source, 'gi'), '').trim();
  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  const title = (lines[0] ?? 'Oferta laboral').replace(/^[^\p{L}\p{N}]+/u, '');
  const body = lines.slice(1).join('\n');
  let domain: string | null = null;
  if (url) {
    try {
      domain = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      domain = null;
    }
  }
  return { title, body, url, domain };
}

function JobCard({ job }: { job: JobPost }) {
  const [open, setOpen] = useState(false);
  const { title, body, url, domain } = useMemo(() => parseJob(job.message), [job.message]);
  const age = formatDistanceToNowStrict(new Date(job.created_at), { locale: es, addSuffix: true });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${open ? 'Contraer' : 'Ver más'}`}
      onPress={() => setOpen((v) => !v)}
      style={styles.card}
    >
      <View style={styles.cardTop}>
        <View style={styles.jobIcon}>
          <Ionicons name="briefcase" size={18} color={softUI.textPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.domain} numberOfLines={1}>{domain ?? 'Oferta laboral'}</Text>
          <Text style={styles.age}>{age}</Text>
        </View>
      </View>

      <Text style={styles.title} numberOfLines={open ? undefined : 2}>{title}</Text>
      {body ? (
        <Text style={styles.body} numberOfLines={open ? undefined : 3}>
          {body}
        </Text>
      ) : null}

      <View style={styles.cardActions}>
        {url ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Postularme"
            onPress={() => void Linking.openURL(url)}
            style={({ pressed }) => [styles.applyBtn, { opacity: pressed ? 0.85 : 1 }]}
          >
            <Text style={styles.applyText}>Postularme</Text>
            <Ionicons name="arrow-forward" size={15} color={softUI.bgMain} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }} />
        {body ? <Text style={styles.more}>{open ? 'Ver menos' : 'Ver más'}</Text> : null}
      </View>
    </Pressable>
  );
}

export default function JobsScreen() {
  const insets = useSafeAreaInsets();
  const posts = useJobPosts();
  const items = useMemo(() => posts.data?.pages.flatMap((p) => p.items) ?? [], [posts.data]);

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <FlatList
        data={posts.isLoading ? [] : items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_SPACE + spacing(6), gap: spacing(3) }}
        ListHeaderComponent={
          <View>
            <LinearGradient
              colors={[`${palette.sol}2E`, `${softUI.bgMain}00`]}
              style={[StyleSheet.absoluteFill, { height: 360 }]}
              pointerEvents="none"
            />
            <View style={{ paddingHorizontal: spacing(4), paddingTop: insets.top + spacing(6) }}>
              <Text style={styles.h1}>
                Tus próximos <Text style={styles.h1Strong}>trabajos</Text>
              </Text>

              <View style={styles.matchar}>
                <Image source={MATCHAR_LOGO} style={styles.matcharLogo} contentFit="contain" accessibilityLabel="Matchar" />
                <Text style={styles.matcharText}>
                  Encontrá ofertas que encajan con tu perfil y recibilas por email y WhatsApp.
                </Text>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Ir a Matchar"
                  onPress={() => void Linking.openURL(MATCHAR_URL)}
                  style={({ pressed }) => [styles.matcharBtn, { opacity: pressed ? 0.85 : 1 }]}
                >
                  <Text style={styles.matcharBtnText}>Buscar trabajo en Matchar</Text>
                  <Ionicons name="arrow-forward" size={16} color={softUI.bgMain} />
                </Pressable>
              </View>

              {posts.isLoading || items.length > 0 ? <Text style={styles.section}>Ofertas de la comunidad</Text> : null}
            </View>
            {posts.isLoading ? (
              <View style={{ paddingHorizontal: spacing(4), gap: spacing(3) }}>
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} style={{ height: 150, borderRadius: softUI.radiusCard }} />
                ))}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: spacing(4) }}>
            <JobCard job={item} />
          </View>
        )}
        onEndReached={() => {
          if (posts.hasNextPage && !posts.isFetchingNextPage) void posts.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          posts.isFetchingNextPage ? <ActivityIndicator color={softUI.textSecondary} style={{ paddingVertical: spacing(4) }} /> : undefined
        }
        refreshing={posts.isRefetching}
        onRefresh={() => void posts.refetch()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  h1: {
    fontFamily: fonts.display,
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -0.8,
    color: softUI.textSecondary,
  },
  h1Strong: {
    color: softUI.textPrimary,
  },
  matchar: {
    marginTop: spacing(5),
    padding: spacing(5),
    gap: spacing(4),
    borderRadius: softUI.radiusCard,
    backgroundColor: softUI.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: `${palette.sol}55`,
  },
  matcharLogo: {
    width: 170,
    height: 29,
  },
  matcharText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: softUI.textSecondary,
  },
  matcharBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(2),
    height: 50,
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.accent,
  },
  matcharBtnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: softUI.bgMain,
  },
  section: {
    fontFamily: fonts.bodyBold,
    fontSize: 18,
    color: softUI.textPrimary,
    marginTop: spacing(7),
    marginBottom: spacing(1),
  },
  card: {
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    padding: spacing(4),
    gap: spacing(3),
  },
  cardMatch: {
    borderColor: `${palette.verde}88`,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
  },
  jobIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  domain: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  age: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    lineHeight: 23,
    color: softUI.textPrimary,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: softUI.textSecondary,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing(1),
  },
  applyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: spacing(5),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.accent,
  },
  applyText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.bgMain,
  },
  more: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textSecondary,
  },
});
