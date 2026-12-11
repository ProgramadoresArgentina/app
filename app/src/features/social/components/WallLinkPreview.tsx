/**
 * Preview de links en posts del Muro (usa la edge function link-preview,
 * misma cache que el chat: ['link_preview', url]).
 *
 * - extractLink(text): primer link del texto, con o sin protocolo
 *   ("github.com/x", "www.x.dev", "https://…"). Sin protocolo → https://.
 * - <WallLinkPreview />: card chica (título + página, miniatura a la derecha), sin descripción.
 * - <LinkifiedText />: texto con los links tocables.
 *
 * Si el sitio no tiene metadatos igual se muestra una card clara con el
 * dominio y la URL, para que siempre se note que el post comparte un sitio.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';

import { router } from 'expo-router';
import { invokeFunction, supabase } from '@/lib/supabase';
import { fonts, palette, softUI, spacing } from '@/theme';

interface PreviewData {
  title: string | null;
  description: string | null;
  image: string | null;
  domain: string;
  url: string;
}

const TLDS = 'com|ar|dev|io|app|net|org|co|me|ai|tech|so|sh|gg|xyz|info|site|page|blog|edu|gov|cloud|tv|link|es|us|uk|ly';
// Con protocolo, con www. o dominio "pelado" con un TLD conocido.
const LINK_RE = new RegExp(
  `(https?:\\/\\/[^\\s<>"']+|www\\.[^\\s<>"']+|\\b[a-z0-9][a-z0-9-]*(?:\\.[a-z0-9-]+)*\\.(?:${TLDS})(?:\\.[a-z]{2})?(?:\\/[^\\s<>"']*)?)`,
  'gi'
);

function normalize(raw: string): string {
  const trimmed = raw.replace(/[.,;:!?)\]]+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Matches de links, sin los dominios de un email (lo que viene pegado a "@"). */
function linkMatches(text: string): { raw: string; index: number }[] {
  const out: { raw: string; index: number }[] = [];
  for (const m of text.matchAll(LINK_RE)) {
    const i = m.index ?? 0;
    if (i > 0 && text[i - 1] === '@') continue;
    out.push({ raw: m[0], index: i });
  }
  return out;
}

export function extractLink(text: string | null | undefined): string | null {
  if (!text) return null;
  const first = linkMatches(text)[0];
  return first ? normalize(first.raw) : null;
}

/** Texto sin el link (si el post es solo el link, queda vacío). */
export function stripLink(text: string, url: string): string {
  const first = linkMatches(text)[0];
  if (!first || normalize(first.raw) !== url) return text;
  return (text.slice(0, first.index) + text.slice(first.index + first.raw.length)).trim();
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').split('/')[0] ?? url;
  }
}

function usePreview(url: string) {
  return useQuery({
    queryKey: ['link_preview', url],
    queryFn: () => invokeFunction<PreviewData>('link-preview', { url }),
    staleTime: 1000 * 60 * 60,
    gcTime: 1000 * 60 * 60 * 24,
    retry: false,
  });
}

function open(url: string) {
  void Linking.openURL(url);
}

export function WallLinkPreview({
  url,
  variant,
  width,
}: {
  url: string;
  variant: 'card' | 'full' | 'compact' | 'list';
  /** Ancho disponible (card de la grilla) para dimensionar la imagen. */
  width?: number;
}) {
  const { data, isLoading } = usePreview(url);
  const domain = data?.domain || domainOf(url);
  const title = data?.title ?? null;
  const image = data?.image ?? null;

  void width;

  // Lista del Muro: solo la imagen del sitio + el link (sin título).
  if (variant === 'list') {
    const shown = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Abrir ${domain}`}
        onPress={() => open(url)}
        style={({ pressed }) => [styles.listCard, { opacity: pressed ? 0.85 : 1 }]}
      >
        <View style={styles.listImage}>
          {image ? (
            <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={150} />
          ) : isLoading ? (
            <ActivityIndicator color={softUI.textSecondary} />
          ) : (
            <Ionicons name="globe-outline" size={26} color={softUI.textSecondary} />
          )}
        </View>
        <View style={styles.listLinkRow}>
          <Ionicons name="link" size={13} color={softUI.textSecondary} />
          <Text style={styles.listLink} numberOfLines={1}>{shown}</Text>
        </View>
      </Pressable>
    );
  }

  // Resto: chico, título + página a la izquierda, miniatura a la derecha.
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${title ?? domain}. Abrir ${domain}`}
      onPress={() => open(url)}
      style={({ pressed }) => [styles.small, { opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.smallTitle} numberOfLines={2}>
          {title ?? (isLoading ? 'Cargando vista previa…' : domain)}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="link" size={12} color={softUI.textSecondary} />
          <Text style={styles.domain} numberOfLines={1}>{domain}</Text>
        </View>
      </View>
      <View style={styles.smallThumb}>
        {image ? (
          <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
        ) : isLoading ? (
          <ActivityIndicator size="small" color={softUI.textSecondary} />
        ) : (
          <Ionicons name="globe-outline" size={22} color={softUI.textSecondary} />
        )}
      </View>
    </Pressable>
  );
}

/** Link detectado en un texto que se está escribiendo (con debounce, para no pedir previews de URLs a medias). */
export function useTypedLink(text: string, delay = 600): string | null {
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setLink(extractLink(text)), delay);
    return () => clearTimeout(id);
  }, [text, delay]);
  return link;
}

/** Texto con los links tocables (subrayados). */
/** Abre el perfil de @usuario (busca el id por username). */
async function openMention(username: string) {
  const { data } = await supabase.from('profiles').select('id').ilike('username', username).maybeSingle();
  if (data?.id) router.push(`/user/${data.id}`);
}

const MENTION_RE = /(^|[^A-Za-z0-9_.])@([A-Za-z0-9_.]{2,30})/g;

/** Texto con links tocables (subrayados) y @menciones resaltadas (→ perfil). */
export function LinkifiedText({ text, style, numberOfLines }: { text: string; style?: TextStyle; numberOfLines?: number }) {
  const parts: { s: string; url?: string; user?: string }[] = [];
  const pushPlain = (chunk: string) => {
    let last = 0;
    for (const m of chunk.matchAll(MENTION_RE)) {
      const at = (m.index ?? 0) + (m[1]?.length ?? 0);
      if (at > last) parts.push({ s: chunk.slice(last, at) });
      parts.push({ s: `@${m[2]}`, user: m[2] });
      last = at + 1 + (m[2]?.length ?? 0);
    }
    if (last < chunk.length) parts.push({ s: chunk.slice(last) });
  };
  let last = 0;
  for (const { raw, index: i } of linkMatches(text)) {
    if (i > last) pushPlain(text.slice(last, i));
    parts.push({ s: raw, url: normalize(raw) });
    last = i + raw.length;
  }
  if (last < text.length) pushPlain(text.slice(last));
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {parts.map((p, i) =>
        p.url ? (
          <Text key={i} style={styles.inlineLink} onPress={() => open(p.url!)} accessibilityRole="link">
            {p.s}
          </Text>
        ) : p.user ? (
          <Text key={i} style={styles.mention} onPress={() => void openMention(p.user!)} accessibilityRole="link">
            {p.s}
          </Text>
        ) : (
          <Text key={i}>{p.s}</Text>
        )
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  mention: {
    fontFamily: fonts.bodyBold,
    color: palette.feedAzul,
  },
  listCard: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: softUI.bgCardHover,
  },
  listImage: {
    width: '100%',
    aspectRatio: 2.4,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(2.5),
  },
  listLink: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textPrimary,
  },
  small: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    backgroundColor: softUI.bgCardHover,
    borderRadius: 14,
    paddingLeft: spacing(3.5),
    paddingRight: spacing(2.5),
    paddingVertical: spacing(2.5),
  },
  smallTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 13.5,
    lineHeight: 18,
    color: softUI.textPrimary,
  },
  smallThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: softUI.bgMain,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    backgroundColor: softUI.bgCardHover,
    borderRadius: 16,
    padding: spacing(2),
  },
  compactThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: softUI.bgMain,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textPrimary,
  },
  domain: {
    flexShrink: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 11.5,
    color: softUI.textSecondary,
  },
  cardTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 13.5,
    lineHeight: 18,
    color: softUI.textPrimary,
  },
  fullCard: {
    backgroundColor: softUI.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    overflow: 'hidden',
  },
  fullTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    lineHeight: 21,
    color: softUI.textPrimary,
  },
  description: {
    fontFamily: fonts.body,
    fontSize: 13.5,
    lineHeight: 19,
    color: softUI.textSecondary,
  },
  noImage: {
    aspectRatio: 2.4,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(1.5),
    paddingHorizontal: spacing(3),
  },
  noImageDomain: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  inlineLink: {
    textDecorationLine: 'underline',
  },
});
