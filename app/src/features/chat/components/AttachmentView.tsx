import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { WebView } from 'react-native-webview';
import { Image } from 'expo-image';
import * as FileSystem from 'expo-file-system/legacy';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';

import { Ionicons } from '@expo/vector-icons';
import { Body } from '@/components/ui';
import { getMediaUrl, useMediaUrl } from '@/lib/media';
import { cancelUpload, useUploadProgress } from '@/lib/sendQueue';
import { fonts, palette, softUI, spacing, useTheme } from '@/theme';
import { Skeleton } from '@/components/Effects';
import { ImageViewer } from '@/components/ImageViewer';
import type { Attachment, MessageWithMeta } from '@/lib/types';

const LOCAL_PREFIX = 'local:';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function UploadProgressBar({ clientId }: { clientId: string }) {
  const t = useTheme();
  const fraction = useUploadProgress((s) => s.progress[clientId]);
  if (fraction === undefined) return null;
  return (
    <View style={{ gap: spacing(1), marginTop: spacing(1) }}>
      <View
        accessibilityLabel={`Subiendo: ${Math.round(fraction * 100)}%`}
        style={{
          height: 4,
          borderRadius: 2,
          backgroundColor: t.colors.surfaceHigh,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            width: `${Math.round(fraction * 100)}%`,
            height: 4,
            backgroundColor: t.colors.primary,
          }}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cancelar subida"
        onPress={() => cancelUpload(clientId)}
      >
        <Body muted style={{ fontSize: 12 }}>
          Cancelar subida
        </Body>
      </Pressable>
    </View>
  );
}

function ImageAttachment({ attachment, localUri }: { attachment: Attachment; localUri: string | null }) {
  const { width: screenW } = useWindowDimensions();
  const [fullscreen, setFullscreen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { url } = useMediaUrl(localUri ? null : attachment.storage_key);
  const uri = localUri ?? url;

  const maxW = Math.min(screenW * 0.62, 280);
  const ratio =
    attachment.width && attachment.height ? attachment.height / attachment.width : 0.75;
  const h = Math.min(maxW * ratio, 360);

  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel="Ver imagen en pantalla completa"
        onPress={() => uri && setFullscreen(true)}
      >
        <View style={{ width: maxW, height: h, borderRadius: 14, overflow: 'hidden' }}>
          {/* Mientras no hay URL o no terminó de cargar: esqueleto del tamaño final. */}
          {!loaded ? <Skeleton style={StyleSheet.absoluteFill} /> : null}
          {!loaded ? (
            <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="image-outline" size={28} color={softUI.textSecondary} />
            </View>
          ) : null}
          {uri ? (
            <Image
              source={{ uri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={180}
              cachePolicy="memory-disk"
              onLoad={() => setLoaded(true)}
            />
          ) : null}
        </View>
      </Pressable>
      <ImageViewer uris={uri ? [uri] : []} visible={fullscreen} onClose={() => setFullscreen(false)} />
    </>
  );
}

function useDownloader(attachment: Attachment) {
  const [busy, setBusy] = useState(false);

  const download = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const url = await getMediaUrl(attachment.storage_key);
      const name =
        attachment.original_name ?? attachment.storage_key.split('/').pop() ?? 'archivo';
      const dest = `${FileSystem.cacheDirectory}${name}`;
      const res = await FileSystem.downloadAsync(url, dest);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(res.uri, { mimeType: attachment.mime });
      } else {
        Alert.alert('Descargado', `Guardado en ${res.uri}`);
      }
    } catch (err) {
      Alert.alert('No se pudo descargar', err instanceof Error ? err.message : 'Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const open = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const url = await getMediaUrl(attachment.storage_key);
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert('No se pudo abrir', err instanceof Error ? err.message : 'Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return { busy, download, open };
}

function extOf(attachment: Attachment): string {
  const fromName = attachment.original_name?.match(/\.([a-z0-9]{2,5})$/i)?.[1];
  return (fromName ?? attachment.mime.split('/')[1] ?? 'archivo').toUpperCase().slice(0, 4);
}

function VideoAttachment({ attachment, isLocal }: { attachment: Attachment; isLocal: boolean }) {
  const { width: screenW } = useWindowDimensions();
  const { busy, open } = useDownloader(attachment);
  const maxW = Math.min(screenW * 0.62, 280);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Abrir video"
      onPress={() => !isLocal && void open()}
      disabled={busy || isLocal}
      style={{ width: maxW, aspectRatio: 16 / 10, borderRadius: 14, overflow: 'hidden', backgroundColor: softUI.bgCardHover, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: `${softUI.bgMain}B3`, alignItems: 'center', justifyContent: 'center' }}>
        {busy ? <ActivityIndicator color={softUI.textPrimary} /> : <Ionicons name="play" size={24} color={softUI.textPrimary} />}
      </View>
      <View style={{ position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: `${softUI.bgMain}B3` }}>
        <Ionicons name="videocam" size={12} color={softUI.textPrimary} />
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 11.5, color: softUI.textPrimary }}>
          {attachment.duration_ms ? `${Math.round(attachment.duration_ms / 1000)}s · ` : ''}
          {formatBytes(attachment.bytes)}
        </Text>
      </View>
    </Pressable>
  );
}

/** Primera página del PDF (iOS la renderiza nativo en el WebView). */
function PdfThumb({ storageKey }: { storageKey: string }) {
  const { url } = useMediaUrl(storageKey);
  const [ready, setReady] = useState(false);
  return (
    <View style={{ height: 150, overflow: 'hidden', backgroundColor: softUI.textPrimary }} pointerEvents="none">
      {url ? (
        <WebView
          source={{ uri: url }}
          style={{ flex: 1, backgroundColor: 'transparent' }}
          scrollEnabled={false}
          onLoadEnd={() => setReady(true)}
          originWhitelist={['*']}
        />
      ) : null}
      {!ready ? <Skeleton style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

/** Card de archivo (con preview de la 1ª página si es PDF en iOS). También se usa en la pestaña Docs de la info del chat. */
export function FileAttachment({ attachment, isLocal, width: fixedWidth }: { attachment: Attachment; isLocal: boolean; width?: number }) {
  const { width: screenW } = useWindowDimensions();
  const { busy, download, open } = useDownloader(attachment);
  const ext = extOf(attachment);
  const isPdf = attachment.mime === 'application/pdf' || ext === 'PDF';
  const width = fixedWidth ?? Math.min(screenW * 0.66, 290);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir archivo ${attachment.original_name ?? ''}`}
      onPress={() => !isLocal && void (isPdf ? open() : download())}
      onLongPress={() => !isLocal && void download()}
      disabled={busy || isLocal}
      style={{ width, borderRadius: 14, overflow: 'hidden', backgroundColor: softUI.bgCardHover }}
    >
      {isPdf && !isLocal && Platform.OS === 'ios' ? <PdfThumb storageKey={attachment.storage_key} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(3), padding: spacing(3) }}>
        <View style={{ width: 40, height: 46, borderRadius: 8, backgroundColor: isPdf ? palette.rojo : softUI.bgCard, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? (
            <ActivityIndicator size="small" color={softUI.textPrimary} />
          ) : (
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 10.5, color: softUI.textPrimary }}>{ext}</Text>
          )}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={2} style={{ fontFamily: fonts.bodyMedium, fontSize: 14, color: softUI.textPrimary }}>
            {attachment.original_name ?? 'Archivo'}
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: softUI.textSecondary }}>
            {ext} · {formatBytes(attachment.bytes)}
          </Text>
        </View>
        {!isLocal ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Descargar" onPress={() => void download()} hitSlop={8}>
            <Ionicons name="download-outline" size={20} color={softUI.textSecondary} />
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Adjunto de un mensaje: imagen, video o archivo (audio va en VoiceNote). */
export function AttachmentView({
  attachment,
  message,
}: {
  attachment: Attachment;
  message: MessageWithMeta;
}) {
  const isLocal = attachment.storage_key.startsWith(LOCAL_PREFIX);
  const localUri = isLocal ? attachment.storage_key.slice(LOCAL_PREFIX.length) : null;
  const uploading =
    !!message.client_id && (message.local_status === 'pending' || message.local_status === 'sending');

  let content: React.ReactNode;
  if (attachment.mime.startsWith('image/')) {
    content = <ImageAttachment attachment={attachment} localUri={localUri} />;
  } else if (attachment.mime.startsWith('video/')) {
    content = <VideoAttachment attachment={attachment} isLocal={isLocal} />;
  } else {
    content = <FileAttachment attachment={attachment} isLocal={isLocal} />;
  }

  return (
    <View>
      {content}
      {uploading && message.client_id ? <UploadProgressBar clientId={message.client_id} /> : null}
    </View>
  );
}
