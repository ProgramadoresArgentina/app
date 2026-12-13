/**
 * Visor de archivos dentro de la app (PDF, documentos, videos, imágenes).
 * Nada se abre en el navegador: el archivo se baja al caché del teléfono y se
 * muestra acá.
 * - iOS: WebView sobre el archivo local (PDF, Word, Excel, PowerPoint, texto,
 *   video e imágenes los dibuja nativo).
 * - Android: PDF con pdf.js (todas las páginas), video/imagen con HTML; el
 *   resto no se puede previsualizar → botón para abrirlo con otra app.
 * Arriba: volver, nombre y compartir/guardar.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { pdfJsHtml } from '@/features/chat/components/AttachmentView';
import { getMediaUrl } from '@/lib/media';
import { fonts, softUI, spacing } from '@/theme';

type Source = { uri: string } | { html: string; baseUrl: string };

/** Android: pasar el PDF en base64 a pdf.js; más grande que esto se vuelve lento. */
const ANDROID_PDF_MAX = 15 * 1024 * 1024;

function extOf(name: string, mime: string): string {
  return (name.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? mime.split('/')[1] ?? 'bin').toLowerCase();
}

export default function FileViewerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { key, name = 'Archivo', mime = 'application/octet-stream', bytes } = useLocalSearchParams<{
    key: string;
    name?: string;
    mime?: string;
    bytes?: string;
  }>();
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(name);
  const isVideo = mime.startsWith('video/');
  const isImage = mime.startsWith('image/');

  useEffect(() => {
    if (!key) return;
    let alive = true;
    (async () => {
      try {
        const url = await getMediaUrl(key);
        // Android: video e imagen se muestran desde la URL (no hace falta bajarlos).
        if (Platform.OS === 'android' && (isVideo || isImage)) {
          const tag = isVideo
            ? `<video src="${url}" controls autoplay playsinline style="width:100%;max-height:100vh"></video>`
            : `<img src="${url}" style="width:100%;height:auto"/>`;
          if (alive)
            setSource({
              html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:${softUI.bgMain};display:flex;align-items:center;justify-content:center;min-height:100vh}</style></head><body>${tag}</body></html>`,
              baseUrl: 'https://localhost/',
            });
          return;
        }
        const safe = key.replace(/[^a-z0-9]/gi, '_').slice(-90);
        const dest = `${FileSystem.cacheDirectory}view_${safe}.${extOf(name, mime)}`;
        const info = await FileSystem.getInfoAsync(dest);
        if (!info.exists) {
          const res = await FileSystem.downloadAsync(url, dest);
          if (res.status !== 200) throw new Error(`No se pudo bajar el archivo (HTTP ${res.status}).`);
        }
        if (!alive) return;
        setLocalUri(dest);
        if (Platform.OS === 'ios') {
          setSource({ uri: dest });
          return;
        }
        if (isPdf && Number(bytes ?? 0) <= ANDROID_PDF_MAX) {
          const b64 = await FileSystem.readAsStringAsync(dest, { encoding: FileSystem.EncodingType.Base64 });
          if (alive) setSource({ html: pdfJsHtml(b64, true), baseUrl: 'https://localhost/' });
          return;
        }
        setUnsupported(true);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'No se pudo abrir el archivo.');
      }
    })();
    return () => {
      alive = false;
    };
  }, [key, name, mime, bytes, isPdf, isVideo, isImage]);

  const share = async () => {
    try {
      let uri = localUri;
      if (!uri && key) {
        const safe = key.replace(/[^a-z0-9]/gi, '_').slice(-90);
        uri = `${FileSystem.cacheDirectory}view_${safe}.${extOf(name, mime)}`;
        const info = await FileSystem.getInfoAsync(uri);
        if (!info.exists) await FileSystem.downloadAsync(await getMediaUrl(key), uri);
      }
      if (uri && (await Sharing.isAvailableAsync())) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: name });
    } catch {
      setError('No se pudo compartir el archivo.');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.bar, { paddingTop: insets.top + spacing(2) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={() => router.back()} hitSlop={8} style={styles.round}>
          <Ionicons name="chevron-back" size={22} color={softUI.textPrimary} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {name}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Compartir o guardar" onPress={() => void share()} hitSlop={8} style={styles.round}>
          <Ionicons name="share-outline" size={20} color={softUI.textPrimary} />
        </Pressable>
      </View>

      <View style={{ flex: 1 }}>
        {source ? (
          <WebView
            source={source}
            style={{ flex: 1, backgroundColor: softUI.bgMain }}
            originWhitelist={['*']}
            allowFileAccess
            allowingReadAccessToURL={FileSystem.cacheDirectory ?? undefined}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            onLoadEnd={() => setReady(true)}
            onMessage={(e) => {
              if (e.nativeEvent.data === 'err') setUnsupported(true);
            }}
            onError={() => setUnsupported(true)}
          />
        ) : null}

        {!ready && !unsupported && !error ? (
          <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
            <ActivityIndicator color={softUI.textSecondary} />
            <Text style={styles.hint}>Abriendo {name}…</Text>
          </View>
        ) : null}

        {unsupported || error ? (
          <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: softUI.bgMain, padding: spacing(8) }]}>
            <Ionicons name="document-text-outline" size={44} color={softUI.textSecondary} />
            <Text style={styles.msg}>{error ?? 'Este tipo de archivo no se puede ver dentro de la app.'}</Text>
            <Pressable accessibilityRole="button" onPress={() => void share()} style={styles.cta}>
              <Ionicons name="open-outline" size={18} color={softUI.bgMain} />
              <Text style={styles.ctaText}>Abrir con otra app</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(3),
  },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textPrimary,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(3),
  },
  hint: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  msg: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: softUI.textSecondary,
    textAlign: 'center',
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    height: 46,
    paddingHorizontal: spacing(5),
    borderRadius: 23,
    backgroundColor: softUI.accent,
    marginTop: spacing(2),
  },
  ctaText: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: softUI.bgMain,
  },
});
