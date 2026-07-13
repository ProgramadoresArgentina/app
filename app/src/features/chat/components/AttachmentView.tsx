import React, { useState } from 'react';
import { Alert, Modal, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import * as FileSystem from 'expo-file-system/legacy';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';

import { Ionicons } from '@expo/vector-icons';
import { Body } from '@/components/ui';
import { getMediaUrl, useMediaUrl } from '@/lib/media';
import { cancelUpload, useUploadProgress } from '@/lib/sendQueue';
import { fonts, spacing, useTheme } from '@/theme';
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
  const t = useTheme();
  const { width: screenW } = useWindowDimensions();
  const [fullscreen, setFullscreen] = useState(false);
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
        <View
          style={{
            width: maxW,
            height: h,
            borderRadius: 12,
            overflow: 'hidden',
            backgroundColor: t.colors.surfaceHigh,
          }}
        >
          {uri ? (
            <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={120} />
          ) : null}
        </View>
      </Pressable>
      <Modal visible={fullscreen} transparent animationType="fade" onRequestClose={() => setFullscreen(false)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar imagen"
          onPress={() => setFullscreen(false)}
          style={{ flex: 1, backgroundColor: '#000000EE', justifyContent: 'center' }}
        >
          {uri ? (
            <Image source={{ uri }} style={{ width: '100%', height: '80%' }} contentFit="contain" />
          ) : null}
        </Pressable>
      </Modal>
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

function VideoAttachment({ attachment, isLocal }: { attachment: Attachment; isLocal: boolean }) {
  const t = useTheme();
  const { busy, download, open } = useDownloader(attachment);
  return (
    <View
      style={{
        backgroundColor: t.colors.surfaceHigh,
        borderRadius: 12,
        padding: spacing(3),
        gap: spacing(2),
        minWidth: 200,
      }}
    >
      <Body style={{ fontFamily: fonts.bodyMedium }}>🎬 Video</Body>
      <Body muted style={{ fontSize: 12 }}>
        {formatBytes(attachment.bytes)}
      </Body>
      {!isLocal ? (
        <View style={{ flexDirection: 'row', gap: spacing(4) }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Abrir video" onPress={() => void open()} disabled={busy}>
            <Text style={{ fontFamily: fonts.bodyMedium, color: t.colors.primary, opacity: busy ? 0.5 : 1 }}>
              Abrir
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Descargar video" onPress={() => void download()} disabled={busy}>
            <Text style={{ fontFamily: fonts.bodyMedium, color: t.colors.primary, opacity: busy ? 0.5 : 1 }}>
              Descargar
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function FileAttachment({ attachment, isLocal }: { attachment: Attachment; isLocal: boolean }) {
  const t = useTheme();
  const { busy, download } = useDownloader(attachment);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Descargar archivo ${attachment.original_name ?? ''}`}
      onPress={() => !isLocal && void download()}
      disabled={busy || isLocal}
      style={{
        backgroundColor: t.colors.surfaceHigh,
        borderRadius: 12,
        padding: spacing(3),
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(3),
        minWidth: 200,
        opacity: busy ? 0.6 : 1,
      }}
    >
      <Ionicons name="document-attach-outline" size={26} color={t.colors.primary} />
      <View style={{ flex: 1 }}>
        <Body numberOfLines={1} style={{ fontFamily: fonts.bodyMedium }}>
          {attachment.original_name ?? 'Archivo'}
        </Body>
        <Body muted style={{ fontSize: 12 }}>
          {formatBytes(attachment.bytes)}
          {!isLocal ? ' · Tocá para descargar' : ''}
        </Body>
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
