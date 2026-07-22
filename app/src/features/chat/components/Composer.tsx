import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';

import { Body } from '@/components/ui';
import { compressImage, MAX_VIDEO_BYTES } from '@/lib/media';
import { sendMediaMessage, sendTextMessage, upsertMessageInQueryCache } from '@/lib/sendQueue';
import { supabase } from '@/lib/supabase';
import { fonts, spacing, useTheme } from '@/theme';
import type { MessageWithMeta, Profile } from '@/lib/types';
import { StickerTray } from './StickerTray';
import { VoiceRecorder } from './VoiceRecorder';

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

function AssetPreview({ asset, onCancel }: { asset: PendingAsset; onCancel: () => void }) {
  const t = useTheme();
  const isImage = asset.mime.startsWith('image/');
  const isVideo = asset.mime.startsWith('video/');

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: t.colors.surface,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: t.colors.border,
        paddingHorizontal: spacing(3),
        paddingVertical: spacing(2),
        gap: spacing(3),
      }}
    >
      {isImage ? (
        <Image
          source={{ uri: asset.uri }}
          style={{ width: 56, height: 56, borderRadius: 8 }}
          contentFit="cover"
        />
      ) : (
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 8,
            backgroundColor: t.colors.surfaceHigh,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons
            name={isVideo ? 'videocam-outline' : 'document-outline'}
            size={26}
            color={t.colors.primary}
          />
        </View>
      )}

      <View style={{ flex: 1, gap: 2 }}>
        <Body numberOfLines={1} style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>
          {asset.originalName ?? (isImage ? 'Imagen' : isVideo ? 'Video' : 'Archivo')}
        </Body>
        <Body muted style={{ fontSize: 12 }}>
          {formatBytes(asset.bytes)}
          {asset.durationMs ? ` · ${Math.round(asset.durationMs / 1000)}s` : ''}
        </Body>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cancelar adjunto"
        onPress={onCancel}
        hitSlop={12}
      >
        <Ionicons name="close-circle" size={22} color={t.colors.textMuted} />
      </Pressable>
    </View>
  );
}

function SendButton({
  canSend,
  sending,
  editing,
  onSend,
  onRecord,
}: {
  canSend: boolean;
  sending: boolean;
  editing: boolean;
  onSend: () => void;
  onRecord: () => void;
  color: string;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={canSend ? (editing ? 'Guardar edición' : 'Enviar') : 'Grabar nota de voz'}
      onPress={canSend ? onSend : onRecord}
      disabled={canSend && sending}
      activeOpacity={0.7}
      style={[
        styles.roundButton,
        {
          backgroundColor: canSend ? '#fff' : 'rgba(255,255,255,0.10)',
          opacity: (canSend && sending) ? 0.6 : 1,
        },
      ]}
    >
      {canSend ? (
        editing
          ? <Ionicons name="checkmark" size={20} color="#0D0F1C" />
          : <Ionicons name="paper-plane" size={18} color="#0D0F1C" />
      ) : (
        <Ionicons name="mic" size={24} color="rgba(255,255,255,0.75)" />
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
  const insets = useSafeAreaInsets();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [text, setText] = useState('');
  const [attachOpen, setAttachOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [pendingAsset, setPendingAsset] = useState<PendingAsset | null>(null);
  const mentionedRef = useRef<Map<string, string>>(new Map());
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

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
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 1,
    });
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
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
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

  const pasteFromClipboard = async () => {
    try {
      if (await Clipboard.hasImageAsync()) {
        const img = await Clipboard.getImageAsync({ format: 'jpeg', jpegQuality: 0.9 });
        if (img?.data) {
          const base64 = img.data.replace(/^data:image\/[a-z]+;base64,/, '');
          const tmp = `${FileSystem.cacheDirectory}paste-${Crypto.randomUUID()}.jpg`;
          await FileSystem.writeAsStringAsync(tmp, base64, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const compressed = await compressImage(tmp);
          setPendingAsset(compressed);
          return;
        }
      }
      const str = await Clipboard.getStringAsync();
      if (str) {
        setText((prev) => prev + str);
      } else {
        Alert.alert('Portapapeles vacío', 'No hay nada para pegar.');
      }
    } catch {
      Alert.alert('Error', 'No pudimos leer el portapapeles.');
    }
  };

  const openCamera = async () => {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) {
      Alert.alert('Permiso necesario', 'Necesitamos acceso a tu cámara para tomar fotos.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 });
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;
    const compressed = await compressImage(asset.uri);
    setPendingAsset(compressed);
  };

  if (recording) {
    return (
      <View style={[styles.bar, { backgroundColor: 'transparent', borderTopWidth: 0, paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 8) }]}>
        <VoiceRecorder
          conversationId={conversationId}
          replyToId={replyTo?.id}
          onFinish={() => {
            setRecording(false);
            onCancelReply();
          }}
        />
      </View>
    );
  }

  const banner = editing ?? replyTo;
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

      <View style={[styles.bar, { backgroundColor: 'transparent', paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 8), borderTopWidth: 0 }]}>
        {/* Plus button — círculo translúcido */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Adjuntar archivo"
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

        {/* Stickers — tray personal, sin texto/adjunto pendiente */}
        {!pendingAsset ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stickers"
            onPress={() => setStickerOpen(true)}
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
            <Ionicons name="happy-outline" size={22} color="rgba(255,255,255,0.75)" />
          </Pressable>
        ) : null}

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

        {/* Cámara rápida (solo cuando no hay texto/adjunto) */}
        {!canSend ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tomar foto"
            onPress={() => void openCamera()}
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
            <Ionicons name="camera-outline" size={20} color="rgba(255,255,255,0.75)" />
          </Pressable>
        ) : null}

        <SendButton
          canSend={canSend}
          sending={sending}
          editing={!!editing}
          onSend={() => void submitText()}
          onRecord={() => setRecording(true)}
          color="#fff"
        />
      </View>

      <Modal visible={attachOpen} transparent animationType="slide" onRequestClose={() => setAttachOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setAttachOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: t.colors.surface }]} onPress={() => {}}>
            {[
              { label: 'Foto o video', icon: <Ionicons name="image-outline" size={22} color={t.colors.primary} />, action: pickFromGallery },
              { label: 'Documento', icon: <Ionicons name="document-outline" size={22} color={t.colors.primary} />, action: pickDocument },
              { label: 'Pegar del portapapeles', icon: <Ionicons name="clipboard-outline" size={22} color={t.colors.primary} />, action: pasteFromClipboard },
            ].map((o) => (
              <Pressable
                key={o.label}
                accessibilityRole="button"
                onPress={() => closeAttachThen(o.action)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing(3),
                  paddingVertical: spacing(3),
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                {o.icon}
                <Body>{o.label}</Body>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      <StickerTray
        visible={stickerOpen}
        onClose={() => setStickerOpen(false)}
        conversationId={conversationId}
        replyToId={replyTo?.id}
        onSent={onCancelReply}
      />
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
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 24,
    paddingVertical: 16,
    paddingBottom: 36,
  },
});
