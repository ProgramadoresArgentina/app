/**
 * Nuevo post del Muro: texto y/o una foto (galería o cámara). Se abre desde
 * la card "Escribile a la comunidad" del Muro y desde tu perfil.
 */
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui';
import { showToast } from '@/components/Toast';
import { useCreateWallPost } from '@/features/social/hooks';
import { WallLinkPreview, useTypedLink } from '@/features/social/components/WallLinkPreview';
import { MentionSuggestions, insertMention, useMentionQuery } from '@/features/social/components/Mentions';
import { useMediaUrl } from '@/lib/media';
import { useSession } from '@/stores/session';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import { withPickerLoading } from '@/components/PickerLoading';

const MAX = 2000;

export default function NewWallPost() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useSession((s) => s.profile);
  const avatar = useMediaUrl(profile?.avatar_key);
  const create = useCreateWallPost();

  const [body, setBody] = useState('');
  const [cursor, setCursor] = useState<number | null>(null);
  const mention = useMentionQuery(body, cursor);
  const [image, setImage] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canPublish = (body.trim().length > 0 || !!image) && !create.isPending;
  const typedLink = useTypedLink(body);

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
    if (result.canceled || !asset) return;
    setImage({ uri: asset.uri, width: asset.width, height: asset.height });
  };

  const publish = () => {
    setError(null);
    create.mutate(
      { body, imageUri: image?.uri ?? null },
      {
        onSuccess: () => {
          showToast({ title: 'Post publicado', subtitle: 'Ya está en el Muro', icon: 'checkmark' });
          router.back();
        },
        onError: (err) => setError(err instanceof Error ? err.message : 'No se pudo publicar.'),
      }
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={[styles.header, { paddingTop: insets.top + spacing(2) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancelar" onPress={() => router.back()} style={styles.round}>
          <Ionicons name="close" size={22} color={softUI.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Nueva publicación</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Publicar"
          onPress={publish}
          disabled={!canPublish}
          style={[styles.publish, { opacity: canPublish ? 1 : 0.4 }]}
        >
          <Text style={styles.publishText}>{create.isPending ? 'Publicando…' : 'Publicar'}</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: spacing(4), gap: spacing(4), paddingBottom: spacing(10) }}
        >
          {error ? <Text style={{ fontFamily: fonts.body, fontSize: 13.5, color: t.colors.danger }}>{error}</Text> : null}

          <View style={{ flexDirection: 'row', gap: spacing(3) }}>
            <Avatar name={profile?.display_name ?? '?'} uri={avatar.url} loading={avatar.isLoading} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={styles.author}>{profile?.display_name}</Text>
              <TextInput
                value={body}
                onChangeText={setBody}
                autoFocus
                multiline
                maxLength={MAX}
                placeholder="¿Qué querés contarle a la comunidad?"
                placeholderTextColor={softUI.textSecondary}
                selectionColor={softUI.textPrimary}
                onSelectionChange={(e) => setCursor(e.nativeEvent.selection.end)}
                style={styles.input}
              />
              {mention ? (
                <MentionSuggestions
                  query={mention.query}
                  onPick={(c) => setBody((b) => insertMention(b, mention.start, cursor, c.username))}
                />
              ) : null}
              {body.length > MAX - 200 ? (
                <Text style={styles.counter}>{MAX - body.length}</Text>
              ) : null}
            </View>
          </View>

          {typedLink ? <WallLinkPreview url={typedLink} variant="compact" /> : null}

          {image ? (
            <View style={[styles.preview, { aspectRatio: Math.max(0.6, Math.min(1.8, image.width / image.height)) }]}>
              <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Quitar foto"
                onPress={() => setImage(null)}
                style={styles.removeImg}
              >
                <Ionicons name="close" size={18} color={softUI.textPrimary} />
              </Pressable>
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: spacing(2) }}>
            <Pressable accessibilityRole="button" onPress={() => void pick('library')} style={styles.tool}>
              <Ionicons name="image-outline" size={18} color={softUI.textPrimary} />
              <Text style={styles.toolText}>{image ? 'Cambiar foto' : 'Foto'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void pick('camera')} style={styles.tool}>
              <Ionicons name="camera-outline" size={18} color={softUI.textPrimary} />
              <Text style={styles.toolText}>Cámara</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(3),
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
    textAlign: 'center',
  },
  publish: {
    backgroundColor: softUI.accent,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(4),
    height: 40,
    justifyContent: 'center',
  },
  publishText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.bgMain,
  },
  author: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  input: {
    minHeight: 120,
    fontFamily: fonts.body,
    fontSize: 18,
    lineHeight: 25,
    color: softUI.textPrimary,
    textAlignVertical: 'top',
    paddingTop: spacing(1),
  },
  counter: {
    alignSelf: 'flex-end',
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  preview: {
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: softUI.bgCard,
  },
  removeImg: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: `${softUI.bgMain}B3`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(4),
    height: 42,
  },
  toolText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textPrimary,
  },
});
