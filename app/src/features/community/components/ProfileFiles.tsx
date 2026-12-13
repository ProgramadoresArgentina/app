/**
 * Pestaña "Archivos" del perfil: grilla de 3 columnas con todo lo que la
 * persona compartió: fotos de sus publicaciones y adjuntos de chats (fotos,
 * videos, PDFs y documentos). Las notas de voz no van.
 *
 * Privacidad: los adjuntos de chats respetan el RLS de attachments, así que
 * de otra persona solo ves lo que compartió en chats/grupos donde estás vos.
 * PDF: preview de la 1ª página (iOS nativo; Android con pdf.js).
 * Tocar: foto → visor; video/PDF → abrir; otros → descargar/compartir.
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useQuery } from '@tanstack/react-query';

import { ImageViewer } from '@/components/ImageViewer';
import { Skeleton } from '@/components/Effects';
import { PdfThumb, extOf, useDownloader } from '@/features/chat/components/AttachmentView';
import type { WallPost } from '@/features/social/hooks';
import { useMediaUrl } from '@/lib/media';
import { supabase } from '@/lib/supabase';
import type { Attachment } from '@/lib/types';
import { fonts, palette, softUI, spacing } from '@/theme';

type FileItem =
  | { kind: 'post'; id: string; at: string; post: WallPost }
  | { kind: 'att'; id: string; at: string; att: Attachment };

function useUserAttachments(userId: string) {
  return useQuery({
    queryKey: ['profile_files', userId],
    queryFn: async (): Promise<Attachment[]> => {
      const { data, error } = await supabase
        .from('attachments')
        .select('*, message:messages!inner(sender_id)')
        .eq('message.sender_id', userId)
        .is('waveform', null)
        .order('created_at', { ascending: false })
        .limit(90);
      if (error) throw new Error(error.message);
      return ((data ?? []) as (Attachment & { mime: string })[]).filter((a) => !a.mime.startsWith('audio/'));
    },
    staleTime: 60_000,
  });
}

function ImageTile({ storageKey, size, onPress }: { storageKey: string; size: number; onPress: () => void }) {
  const { url } = useMediaUrl(storageKey);
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel="Ver foto" onPress={onPress} style={[styles.tile, { width: size, height: size }]}>
      {url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" /> : <Skeleton style={StyleSheet.absoluteFill} />}
    </Pressable>
  );
}

function DocTile({ att, size }: { att: Attachment; size: number }) {
  const { busy, open, download } = useDownloader(att);
  const ext = extOf(att);
  const isPdf = att.mime === 'application/pdf' || ext === 'PDF';
  const isVideo = att.mime.startsWith('video/');
  const name = att.original_name ?? (isVideo ? 'Video' : 'Archivo');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${isVideo ? 'Abrir video' : 'Abrir archivo'} ${name}`}
      onPress={() => void open()}
      onLongPress={() => void download()}
      disabled={busy}
      style={[styles.tile, styles.docTile, { width: size, height: size }]}
    >
      {isPdf ? (
        <View style={StyleSheet.absoluteFill}>
          <PdfThumb storageKey={att.storage_key} height={size} />
        </View>
      ) : (
        <View style={styles.docIcon}>
          <Ionicons name={isVideo ? 'play' : 'document-text-outline'} size={isVideo ? 26 : 28} color={softUI.textPrimary} />
        </View>
      )}
      {/* Pie: tipo + nombre */}
      <View style={styles.docFoot}>
        <View style={[styles.ext, { backgroundColor: isPdf ? palette.rojo : isVideo ? palette.feedAzul : softUI.bgCardHover }]}>
          <Text style={styles.extText}>{isVideo ? 'VIDEO' : ext}</Text>
        </View>
        <Text style={styles.docName} numberOfLines={1}>
          {name}
        </Text>
      </View>
      {busy ? (
        <View style={[StyleSheet.absoluteFill, styles.busy]}>
          <ActivityIndicator color={softUI.textPrimary} />
        </View>
      ) : null}
    </Pressable>
  );
}

export function ProfileFiles({ userId, posts, size }: { userId: string; posts: WallPost[]; size: number }) {
  const router = useRouter();
  const atts = useUserAttachments(userId);
  const [viewer, setViewer] = useState<string | null>(null);
  const viewerUrl = useMediaUrl(viewer);

  const items = useMemo<FileItem[]>(() => {
    const fromPosts: FileItem[] = posts
      .filter((p) => p.image_key)
      .map((p) => ({ kind: 'post', id: `p-${p.id}`, at: p.created_at, post: p }));
    const fromChats: FileItem[] = (atts.data ?? []).map((a) => ({ kind: 'att', id: `a-${a.id}`, at: a.created_at, att: a }));
    return [...fromPosts, ...fromChats].sort((a, b) => b.at.localeCompare(a.at));
  }, [posts, atts.data]);

  if (atts.isLoading) {
    return (
      <View style={styles.grid}>
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} style={{ width: size, height: size, borderRadius: 10 }} />
        ))}
      </View>
    );
  }
  if (!items.length) return <Text style={styles.empty}>Todavía no compartió archivos.</Text>;

  return (
    <>
      <View style={styles.grid}>
        {items.map((it) =>
          it.kind === 'post' ? (
            <ImageTile
              key={it.id}
              storageKey={it.post.image_key!}
              size={size}
              onPress={() => router.push({ pathname: '/wall/[id]', params: { id: it.post.id } })}
            />
          ) : it.att.mime.startsWith('image/') ? (
            <ImageTile key={it.id} storageKey={it.att.storage_key} size={size} onPress={() => setViewer(it.att.storage_key)} />
          ) : (
            <DocTile key={it.id} att={it.att} size={size} />
          )
        )}
      </View>
      <ImageViewer uris={viewerUrl.url ? [viewerUrl.url] : []} visible={!!viewer} onClose={() => setViewer(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(1),
  },
  tile: {
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: softUI.bgCard,
  },
  docTile: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  docIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing(5),
  },
  docFoot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    padding: spacing(1.5),
    backgroundColor: `${softUI.bgMain}D9`,
  },
  ext: {
    paddingHorizontal: 5,
    height: 17,
    borderRadius: 5,
    justifyContent: 'center',
  },
  extText: {
    fontFamily: fonts.bodyBold,
    fontSize: 9.5,
    color: softUI.textPrimary,
  },
  docName: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    color: softUI.textPrimary,
  },
  busy: {
    backgroundColor: `${softUI.bgMain}99`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    color: softUI.textSecondary,
    textAlign: 'center',
    paddingVertical: spacing(8),
  },
});
