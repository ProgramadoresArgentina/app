import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View, type TextInputInstance } from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

import { Body } from '@/components/ui';
import { compressImage, MAX_VIDEO_BYTES } from '@/lib/media';
import { sendMediaMessage, sendTextMessage, upsertMessageInQueryCache } from '@/lib/sendQueue';
import { supabase } from '@/lib/supabase';
import { fonts, palette, softUI, spacing, useTheme } from '@/theme';
import type { MessageWithMeta, Profile } from '@/lib/types';
import { MicButton, RecordingStrip, useVoiceRecorder } from './VoiceRecorder';
import { useSharedValue } from 'react-native-reanimated';
import { withPickerLoading } from '@/components/PickerLoading';

type MentionCandidate = Pick<Profile, 'id' | 'username' | 'display_name'>;

interface PendingAsset {
  uri: string;
  mime: string;
  ext: string;
  bytes: number;
  width?: number;
  height?: number;
  durationMs?: number;
  originalName?: string;
}

function extFromUri(uri: string, fallback: string): string {
  const m = uri.match(/\.([a-z0-9]{2,5})(\?|$)/i);
  return m?.[1]?.toLowerCase() ?? fallback;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fileExt(asset: PendingAsset): string {
  return (asset.ext || asset.mime.split('/')[1] || 'archivo').toUpperCase().slice(0, 4);
}

/** Vista previa del adjunto antes de enviar: foto/video grande o card de archivo. */
/**
 * Adjunto elegido y TODAVÍA NO enviado: bandeja tipo borrador encima del
 * input (borde punteado, etiqueta "Sin enviar", miniatura chica) para que
 * no se confunda con un mensaje ya enviado.
 */
function AssetPreview({ asset, onCancel }: { asset: PendingAsset; onCancel: () => void }) {
  const isImage = asset.mime.startsWith('image/');
  const isVideo = asset.mime.startsWith('video/');
  const kind = isImage ? 'Foto' : isVideo ? 'Video' : 'Archivo';
  const name = asset.originalName ?? (isImage ? 'Foto de la galería' : isVideo ? 'Video' : 'Archivo');
  const meta = [
    isImage || isVideo ? null : fileExt(asset),
    formatBytes(asset.bytes),
    asset.durationMs ? `${Math.round(asset.durationMs / 1000)} s` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.previewWrap}>
      <View style={styles.previewHead}>
        <View style={styles.previewDraftPill}>
          <Ionicons name="time-outline" size={12} color={palette.naranja} />
          <Text style={styles.previewDraftText}>{kind} sin enviar</Text>
        </View>
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quitar adjunto"
          onPress={onCancel}
          hitSlop={10}
          style={({ pressed }) => [styles.previewRemove, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="trash-outline" size={14} color={softUI.textSecondary} />
          <Text style={styles.previewRemoveText}>Quitar</Text>
        </Pressable>
      </View>

      <View style={styles.previewBody}>
        {isImage || isVideo ? (
          <View style={styles.previewThumb}>
            {isImage ? (
              <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : null}
            {isVideo ? (
              <View style={styles.playCircle}>
                <Ionicons name="play" size={16} color={softUI.bgMain} />
              </View>
            ) : null}
          </View>
        ) : (
          <View style={[styles.previewThumb, styles.previewFileIcon]}>
            <Ionicons name="document-text" size={22} color={softUI.textPrimary} />
            <Text style={styles.previewFileExt}>{fileExt(asset)}</Text>
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.previewFileName} numberOfLines={1}>{name}</Text>
          <Text style={styles.previewFileMeta} numberOfLines={1}>{meta}</Text>
          <Text style={styles.previewHint} numberOfLines={1}>Sumá un mensaje si querés y tocá enviar</Text>
        </View>
        <Ionicons name="arrow-down" size={16} color={softUI.textSecondary} />
      </View>
    </View>
  );
}

function SendButton({
  sending,
  editing,
  onSend,
}: {
  canSend: boolean;
  sending: boolean;
  editing: boolean;
  onSend: () => void;
  color: string;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={editing ? 'Guardar edición' : 'Enviar'}
      onPress={onSend}
      disabled={sending}
      activeOpacity={0.7}
      style={[styles.roundButton, { backgroundColor: softUI.accent, opacity: sending ? 0.6 : 1 }]}
    >
      {editing ? (
        <Ionicons name="checkmark" size={20} color={softUI.bgMain} />
      ) : (
        <Ionicons name="paper-plane" size={18} color={softUI.bgMain} />
      )}
    </TouchableOpacity>
  );
}

export function Composer({
  conversationId,
  isGroup,
  isAdmin,
  members,
  replyTo,
  onCancelReply,
  editing,
  onCancelEdit,
  onTyping,
}: {
  conversationId: string;
  isGroup: boolean;
  isAdmin: boolean;
  members: MentionCandidate[];
  replyTo: MessageWithMeta | null;
  onCancelReply: () => void;
  editing: MessageWithMeta | null;
  onCancelEdit: () => void;
  onTyping: () => void;
}) {
  const t = useTheme();
  const [text, setText] = useState('');
  const [attachOpen, setAttachOpen] = useState(false);
  const rec = useVoiceRecorder(conversationId, replyTo?.id, onCancelReply);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const [sending, setSending] = useState(false);
  const [pendingAsset, setPendingAsset] = useState<PendingAsset | null>(null);
  const mentionedRef = useRef<Map<string, string>>(new Map());
  const inputRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    if (editing) {
      setText(editing.body ?? '');
      inputRef.current?.focus();
    }
  }, [editing]);

  const mentionQuery = useMemo(() => {
    if (!isGroup) return null;
    const m = text.match(/@([a-z0-9_]*)$/);
    return m ? (m[1] ?? '') : null;
  }, [text, isGroup]);

  const mentionMatches = useMemo(() => {
    if (mentionQuery === null) return [];
    const regular = members
      .filter((u) => u.username.toLowerCase().startsWith(mentionQuery.toLowerCase()))
      .slice(0, 5);
    // @todos solo disponible para admins en grupos
    const todosMatch =
      isGroup && isAdmin && 'todos'.startsWith(mentionQuery.toLowerCase())
        ? [{ id: '__todos__', username: 'todos', display_name: 'Notificar a todos' }]
        : [];
    return [...todosMatch, ...regular];
  }, [mentionQuery, members, isGroup, isAdmin]);

  const pickMention = (u: MentionCandidate) => {
    mentionedRef.current.set(u.username, u.id);
    setText((prev) => prev.replace(/@[a-z0-9_]*$/, `@${u.username} `));
    inputRef.current?.focus();
  };

  const collectMentions = (body: string): string[] => {
    const ids: string[] = [];
    for (const [username, id] of mentionedRef.current) {
      // '__todos__' no es un UUID real — se maneja por el flag mentionAll, no por el array
      if (id === '__todos__') continue;
      if (body.includes(`@${username}`)) ids.push(id);
    }
    return ids;
  };

  const submitText = async () => {
    const body = text.trim();
    if ((!body && !pendingAsset) || sending) return;
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSending(true);
    try {
      if (editing) {
        const editedAt = new Date().toISOString();
        const { error } = await supabase
          .from('messages')
          .update({ body, edited_at: editedAt })
          .eq('id', editing.id);
        if (error) throw new Error(error.message);
        upsertMessageInQueryCache(conversationId, { ...editing, body, edited_at: editedAt });
        onCancelEdit();
      } else if (pendingAsset) {
        await sendMediaMessage(conversationId, pendingAsset, { replyToId: replyTo?.id, body: body || undefined });
        setPendingAsset(null);
        onCancelReply();
      } else {
        await sendTextMessage(conversationId, body, {
          replyToId: replyTo?.id,
          mentions: collectMentions(body),
          mentionAll: isGroup && isAdmin && body.includes('@todos'),
        });
        onCancelReply();
      }
      setText('');
      mentionedRef.current.clear();
    } catch (err) {
      console.error('[Composer] submitText error:', err);
      Alert.alert('Error', 'No pudimos enviar el mensaje. Probá de nuevo.');
    } finally {
      setSending(false);
    }
  };

  // Cierra el modal y espera que termine la animación antes de abrir pickers nativos
  const closeAttachThen = (fn: () => Promise<void>) => {
    setAttachOpen(false);
    setTimeout(() => { void fn(); }, 400);
  };

  const pickFromGallery = async () => {
    const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!granted) {
      Alert.alert('Permiso necesario', 'Necesitamos acceso a tu galería para adjuntar archivos.');
      return;
    }
    const result = await withPickerLoading(() => ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 1,
    }));
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;

    if (asset.type === 'video') {
      const info = await FileSystem.getInfoAsync(asset.uri, { size: true });
      const bytes = info.exists ? ((info as any).size ?? 0) : 0;
      if (bytes > MAX_VIDEO_BYTES) {
        Alert.alert('Video muy pesado', `El límite es ${Math.round(MAX_VIDEO_BYTES / 1024 / 1024)} MB.`);
        return;
      }
      const mime = asset.mimeType ?? 'video/mp4';
      // iOS library URIs (ph://...) have no file extension; derive ext from MIME type.
      const MIME_EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
      const ext = MIME_EXT[mime] ?? extFromUri(asset.uri, 'mp4');
      setPendingAsset({
        uri: asset.uri,
        mime,
        ext,
        bytes,
        width: asset.width,
        height: asset.height,
        durationMs: asset.duration ? Math.round(asset.duration) : undefined,
      });
    } else {
      const compressed = await compressImage(asset.uri);
      setPendingAsset(compressed);
    }
  };

  const pickDocument = async () => {
    const result = await withPickerLoading(() => DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true }), 'Abriendo archivos…');
    const doc = result.assets?.[0];
    if (result.canceled || !doc) return;
    setPendingAsset({
      uri: doc.uri,
      mime: doc.mimeType ?? 'application/pdf',
      ext: extFromUri(doc.name ?? doc.uri, 'pdf'),
      bytes: doc.size ?? 0,
      originalName: doc.name,
    });
  };

  const openCamera = async () => {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) {
      Alert.alert('Permiso necesario', 'Necesitamos acceso a tu cámara para tomar fotos.');
      return;
    }
    const result = await withPickerLoading(() => ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 }), 'Abriendo cámara…');
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;
    const compressed = await compressImage(asset.uri);
    setPendingAsset(compressed);
  };

  // El espacio del teclado / home indicator lo maneja la pantalla del chat
  // (spacer animado con el teclado): acá el padding inferior es fijo para que no salte.

  const banner = editing ?? replyTo;
  const recActive = rec.mode !== 'idle';
  const canSend = !!(text.trim() || pendingAsset);

  return (
    <View style={{ borderTopWidth: 0 }}>
      {banner ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: t.colors.surface,
            paddingHorizontal: spacing(4),
            paddingVertical: spacing(2),
            gap: spacing(2),
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: t.colors.primary }}>
              {editing ? 'Editando mensaje' : `Respondiendo a ${replyTo?.sender?.display_name ?? ''}`}
            </Text>
            <Body muted numberOfLines={1} style={{ fontSize: 13 }}>
              {banner.body ?? '📎 Adjunto'}
            </Body>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancelar"
            onPress={editing ? () => { onCancelEdit(); setText(''); } : onCancelReply}
            hitSlop={12}
          >
            <Ionicons name="close" size={20} color={t.colors.textMuted} />
          </Pressable>
        </View>
      ) : null}

      {pendingAsset ? (
        <AssetPreview asset={pendingAsset} onCancel={() => setPendingAsset(null)} />
      ) : null}

      {mentionMatches.length > 0 ? (
        <View style={{ backgroundColor: t.colors.surface }}>
          {mentionMatches.map((u) => (
            <Pressable
              key={u.id}
              accessibilityRole="button"
              accessibilityLabel={`Mencionar a ${u.display_name}`}
              onPress={() => pickMention(u)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                gap: spacing(2),
                paddingHorizontal: spacing(4),
                paddingVertical: spacing(2),
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Body style={{ fontFamily: fonts.bodyMedium }}>{u.display_name}</Body>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={[styles.bar, { backgroundColor: 'transparent', paddingBottom: 8, borderTopWidth: 0 }]}>
        {recActive ? (
          <RecordingStrip rec={rec} dragX={dragX} />
        ) : (
          <>
            {/* Plus button — círculo translúcido */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Adjuntar foto, cámara o archivo"
              onPress={() => setAttachOpen(true)}
              hitSlop={8}
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                backgroundColor: 'rgba(255,255,255,0.10)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="add" size={22} color="rgba(255,255,255,0.75)" />
            </Pressable>

            <TextInput
              ref={inputRef}
              accessibilityLabel="Escribí un mensaje"
              placeholder={pendingAsset ? 'Agregá un caption…' : 'Mensaje…'}
              placeholderTextColor="rgba(255,255,255,0.35)"
              value={text}
              onChangeText={(v) => {
                setText(v);
                onTyping();
              }}
              onKeyPress={(e) => {
                if (Platform.OS !== 'web') return;
                const ev = e.nativeEvent as { key: string; shiftKey?: boolean };
                if (ev.key === 'Enter' && !ev.shiftKey) {
                  e.preventDefault();
                  if (canSend && !sending) void submitText();
                }
              }}
              multiline
              style={{
                flex: 1,
                maxHeight: 120,
                backgroundColor: 'rgba(255,255,255,0.09)',
                borderRadius: 22,
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.07)',
                paddingHorizontal: spacing(4),
                paddingVertical: spacing(2.5),
                color: '#fff',
                fontFamily: fonts.body,
                fontSize: 15,
              }}
            />
          </>
        )}

        {canSend && !recActive ? (
            <SendButton
              canSend={canSend}
              sending={sending}
              editing={!!editing}
              onSend={() => void submitText()}
              color="#fff"
            />
        ) : (
          <MicButton rec={rec} dragX={dragX} dragY={dragY} />
        )}
      </View>

      <Modal visible={attachOpen} transparent animationType="slide" onRequestClose={() => setAttachOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setAttachOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: t.colors.surface }]} onPress={() => {}}>
            <View style={styles.grabber} />
            <View style={styles.attachGrid}>
              {[
                { label: 'Cámara', icon: 'camera' as const, color: palette.rojo, action: openCamera },
                { label: 'Galería', icon: 'images' as const, color: palette.feedAzul, action: pickFromGallery },
                { label: 'Archivo', icon: 'document-text' as const, color: palette.verde, action: pickDocument },
              ].map((o) => (
                <Pressable
                  key={o.label}
                  accessibilityRole="button"
                  accessibilityLabel={o.label}
                  onPress={() => closeAttachThen(o.action)}
                  style={({ pressed }) => [styles.attachItem, { opacity: pressed ? 0.7 : 1 }]}
                >
                  <View style={[styles.attachCircle, { backgroundColor: o.color }]}>
                    <Ionicons name={o.icon} size={26} color={softUI.textPrimary} />
                  </View>
                  <Text style={styles.attachLabel}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 8,
    paddingTop: 8,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  roundButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewWrap: {
    marginHorizontal: spacing(3),
    marginBottom: spacing(2),
    padding: spacing(3),
    gap: spacing(2.5),
    borderRadius: 18,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: `${palette.naranja}88`,
    backgroundColor: `${palette.naranja}0F`,
  },
  previewHead: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  previewDraftPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 22,
    paddingHorizontal: spacing(2),
    borderRadius: 11,
    backgroundColor: `${palette.naranja}26`,
  },
  previewDraftText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11.5,
    color: palette.naranja,
  },
  previewRemove: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 26,
    paddingHorizontal: spacing(2.5),
    borderRadius: 13,
    backgroundColor: softUI.bgCardHover,
  },
  previewRemoveText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  previewBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
  },
  previewThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewFileIcon: {
    gap: 1,
  },
  previewFileExt: {
    fontFamily: fonts.bodyBold,
    fontSize: 9,
    color: softUI.textSecondary,
  },
  previewFileName: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  previewFileMeta: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  previewHint: {
    fontFamily: fonts.body,
    fontSize: 11.5,
    color: palette.naranja,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 40,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: softUI.bgCardHover,
    marginBottom: 24,
  },
  attachGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  attachItem: {
    alignItems: 'center',
    gap: 8,
    width: 84,
  },
  attachCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textPrimary,
  },
});
