/**
 * Composer inline del muro ("Escribile a la comunidad"). Se usa arriba del
 * Muro y en la pestaña Posts de mi perfil.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { showToast } from '@/components/Toast';
import { useCreateWallPost } from '@/features/social/hooks';
import { MentionSuggestions, insertMention, useMentionQuery } from '@/features/social/components/Mentions';
import { WallLinkPreview, useTypedLink } from '@/features/social/components/WallLinkPreview';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import { withPickerLoading } from '@/components/PickerLoading';

/**
 * "Escribile a la comunidad": editor inline de posts del muro (mismo diseño
 * de card). Se escribe ahí mismo; foto y cámara adjuntan una imagen con
 * vista previa, y el botón de enviar aparece cuando hay algo para publicar.
 */
export function StartCard() {
  const t = useTheme();
  const create = useCreateWallPost();
  const [body, setBody] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canPublish = (body.trim().length > 0 || !!image) && !create.isPending;
  const typedLink = useTypedLink(body);
  const [cursor, setCursor] = useState<number | null>(null);
  const mention = useMentionQuery(body, cursor);

  const pick = async (source: 'library' | 'camera') => {
    setError(null);
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError(source === 'camera' ? 'Necesitamos permiso para usar la cámara.' : 'Necesitamos permiso para acceder a tus fotos.');
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.9 };
    const result =
      await withPickerLoading(
        () => (source === 'camera' ? ImagePicker.launchCameraAsync(opts) : ImagePicker.launchImageLibraryAsync(opts)),
        source === 'camera' ? 'Abriendo cámara…' : 'Abriendo galería…',
      );
    const asset = result.assets?.[0];
    if (!result.canceled && asset) setImage(asset.uri);
  };

  const publish = () => {
    setError(null);
    create.mutate(
      { body, imageUri: image },
      {
        onSuccess: () => {
          setBody('');
          setImage(null);
          Keyboard.dismiss();
          showToast({ title: 'Post publicado', subtitle: 'Ya está en el Muro', icon: 'checkmark' });
        },
        onError: (err) => setError(err instanceof Error ? err.message : 'No se pudo publicar.'),
      }
    );
  };

  return (
    <View style={[styles.bento, { gap: spacing(5) }]}>
      <TextInput
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={2000}
        editable={!create.isPending}
        placeholder="Escribile a la comunidad…"
        placeholderTextColor={softUI.textSecondary}
        selectionColor={softUI.textPrimary}
        accessibilityLabel="Escribir un post para la comunidad"
        onSelectionChange={(e) => setCursor(e.nativeEvent.selection.end)}
        style={styles.startInput}
      />
      {mention ? (
        <MentionSuggestions
          query={mention.query}
          onPick={(c) => setBody((b) => insertMention(b, mention.start, cursor, c.username))}
        />
      ) : null}
      {typedLink ? <WallLinkPreview url={typedLink} variant="compact" /> : null}
      {image ? (
        <View style={styles.startPreview}>
          <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" />
          <Pressable accessibilityRole="button" accessibilityLabel="Quitar foto" onPress={() => setImage(null)} style={styles.startRemove}>
            <Ionicons name="close" size={14} color={softUI.textPrimary} />
          </Pressable>
        </View>
      ) : null}
      {error ? <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.colors.danger }}>{error}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={styles.sparkChip}>
          <Ionicons name="sparkles" size={12} color={softUI.textPrimary} />
          <Text style={styles.sparkChipText}>Nueva publicación</Text>
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', gap: spacing(2) }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Adjuntar foto" onPress={() => void pick('library')} hitSlop={6} style={styles.miniCircle}>
            <Ionicons name="image-outline" size={15} color={softUI.textPrimary} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Sacar foto" onPress={() => void pick('camera')} hitSlop={6} style={styles.miniCircle}>
            <Ionicons name="camera-outline" size={15} color={softUI.textPrimary} />
          </Pressable>
          {canPublish || create.isPending ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Publicar"
              onPress={publish}
              disabled={!canPublish}
              hitSlop={6}
              style={[styles.miniCircle, styles.sendCircle]}
            >
              {create.isPending ? (
                <ActivityIndicator size="small" color={softUI.bgMain} />
              ) : (
                <Ionicons name="arrow-up" size={16} color={softUI.bgMain} />
              )}
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bento: {
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    padding: spacing(4),
  },
  sparkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: softUI.bgCardHover,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(1.5),
  },
  sparkChipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12.5,
    color: softUI.textPrimary,
  },
  startInput: {
    fontFamily: fonts.body,
    fontSize: 18,
    lineHeight: 25,
    color: softUI.textPrimary,
    minHeight: 96,
    maxHeight: 200,
    padding: 0,
    textAlignVertical: 'top',
  },
  startPreview: {
    width: 96,
    height: 96,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: softUI.bgCardHover,
  },
  startRemove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: `${softUI.bgMain}B3`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendCircle: {
    backgroundColor: softUI.accent,
    borderColor: softUI.accent,
  },
  miniCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
