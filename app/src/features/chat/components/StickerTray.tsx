/**
 * Tray de stickers propio: grilla de imágenes guardadas por el usuario,
 * tap para enviar al chat abierto. No son los stickers reales de WhatsApp
 * (viven en un sandbox privado de esa app, inaccesible desde otra) — este
 * es un tray propio, reutilizable, sin volver a subir el archivo en cada envío.
 */
import React from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';

import { Body } from '@/components/ui';
import { BottomSheet } from '@/components/BottomSheet';
import { getMediaUrl, useMediaUrl } from '@/lib/media';
import { sendStickerMessage } from '@/lib/sendQueue';
import { useAddSticker, useDeleteSticker, useStickers, type Sticker } from '@/features/chat/useStickers';
import { fonts, softUI, spacing, useTheme } from '@/theme';

const TILE = 84;

function StickerTile({ sticker, onPress, onLongPress }: { sticker: Sticker; onPress: () => void; onLongPress: () => void }) {
  const t = useTheme();
  const { url } = useMediaUrl(sticker.storage_key);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Enviar sticker"
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        width: TILE,
        height: TILE,
        margin: spacing(1.5),
        borderRadius: 14,
        backgroundColor: t.colors.surfaceHigh,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {url ? (
        <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
      ) : (
        <ActivityIndicator size="small" color={t.colors.textMuted} />
      )}
    </Pressable>
  );
}

export function StickerTray({
  visible,
  onClose,
  conversationId,
  replyToId,
  onSent,
}: {
  visible: boolean;
  onClose: () => void;
  conversationId: string;
  replyToId?: string;
  /** Se llama tras encolar el envío (p.ej. para limpiar el banner de respuesta). */
  onSent?: () => void;
}) {
  const t = useTheme();
  const stickers = useStickers();
  const addSticker = useAddSticker();
  const deleteSticker = useDeleteSticker();

  const send = async (sticker: Sticker) => {
    onClose();
    const meta = {
      storageKey: sticker.storage_key,
      mime: sticker.mime,
      bytes: sticker.bytes,
      width: sticker.width ?? undefined,
      height: sticker.height ?? undefined,
    };
    // La URL firmada de preview es solo para que el mensaje optimista se vea
    // al instante; si falla, igual se envía y se resuelve al confirmar.
    let previewUri = '';
    try {
      previewUri = await getMediaUrl(sticker.storage_key);
    } catch {
      // sin preview inmediato, no bloquea el envío
    }
    await sendStickerMessage(conversationId, meta, previewUri, { replyToId });
    onSent?.();
  };

  const confirmDelete = (sticker: Sticker) => {
    Alert.alert('Quitar sticker', '¿Quitarlo de tu tray? Los que ya enviaste no se borran de los chats.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Quitar', style: 'destructive', onPress: () => deleteSticker.mutate(sticker.id) },
    ]);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Stickers"
      panelStyle={{ minHeight: '45%', maxHeight: '75%' }}
    >
      <FlatList
        data={stickers.data ?? []}
        keyExtractor={(s) => s.id}
        numColumns={4}
        contentContainerStyle={{ paddingHorizontal: spacing(2.5), paddingBottom: spacing(6) }}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: spacing(1.5) }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Agregar sticker desde la galería"
              onPress={() => addSticker.mutate()}
              disabled={addSticker.isPending}
              style={({ pressed }) => ({
                width: TILE,
                height: TILE,
                margin: spacing(1.5),
                borderRadius: 14,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: softUI.accent,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.7 : 1,
              })}
            >
              {addSticker.isPending ? (
                <ActivityIndicator size="small" color={softUI.accent} />
              ) : (
                <Ionicons name="add" size={28} color={softUI.accent} />
              )}
            </Pressable>
          </View>
        }
        ListEmptyComponent={
          stickers.isLoading ? null : (
            <View style={{ paddingHorizontal: spacing(4), paddingTop: spacing(2), flex: 1 }}>
              <Body muted style={{ fontSize: 13 }}>
                Todavía no tenés stickers. Tocá el + para agregar uno desde tu galería — quedará
                guardado para reenviarlo cuando quieras.
              </Body>
            </View>
          )
        }
        renderItem={({ item }) => (
          <StickerTile
            sticker={item}
            onPress={() => void send(item)}
            onLongPress={() => confirmDelete(item)}
          />
        )}
      />
      {addSticker.error ? (
        <Body style={{ color: t.colors.danger, fontSize: 12, textAlign: 'center', fontFamily: fonts.body }}>
          {addSticker.error instanceof Error ? addSticker.error.message : 'No pudimos agregar el sticker.'}
        </Body>
      ) : null}
    </BottomSheet>
  );
}
