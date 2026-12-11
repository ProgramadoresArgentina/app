/**
 * Formulario compartido de creación/edición de posts: portada + editor tipo
 * Medium (título y cuerpo en una sola superficie, sin cajas ni bordes).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

import { Button, ErrorBanner } from '@/components/ui';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import { compressImage, getMediaUrl, getUploadUrl, uploadWithProgress, useMediaUrl } from '@/lib/media';
import { errorMessage } from '@/features/community/hooks';
import type { PostInput } from '@/features/posts/hooks';
import { MediumEditor, type MediumEditorHandle } from './MediumEditor';
import { withPickerLoading } from '@/components/PickerLoading';

async function pickAndCompressImage(aspect?: [number, number]) {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('Necesitamos permiso para acceder a tus fotos.');
  const result = await withPickerLoading(() => ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing: !!aspect,
    aspect,
    quality: 0.9,
  }));
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return null;
  return compressImage(asset.uri);
}

async function uploadPostImage(compressed: Awaited<ReturnType<typeof compressImage>>): Promise<string> {
  const { storage_key, upload_url } = await getUploadUrl({
    scope: 'post_cover',
    mime: compressed.mime,
    bytes: compressed.bytes,
    ext: compressed.ext,
  });
  await uploadWithProgress(upload_url, compressed.uri, compressed.mime).promise;
  return storage_key;
}

function PlainAction({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(1.5),
        opacity: disabled ? 0.5 : pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={icon} size={16} color={softUI.textSecondary} />
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13.5, color: softUI.textSecondary }}>{label}</Text>
    </Pressable>
  );
}

interface PostEditorProps {
  initialTitle?: string;
  initialBodyHtml?: string;
  initialCoverKey?: string | null;
  primaryLabel: string;
  saving: boolean;
  onSubmit: (input: PostInput) => void;
  secondaryLabel?: string;
  savingSecondary?: boolean;
  onSecondary?: (input: PostInput) => void;
  error?: string | null;
}

export function PostEditor({
  initialTitle = '',
  initialBodyHtml = '',
  initialCoverKey = null,
  primaryLabel,
  saving,
  onSubmit,
  secondaryLabel,
  savingSecondary,
  onSecondary,
  error,
}: PostEditorProps) {
  const editorRef = useRef<MediumEditorHandle>(null);
  const insets = useSafeAreaInsets();

  const [title, setTitle] = useState(initialTitle);
  const [bodyHtml, setBodyHtml] = useState(initialBodyHtml);
  const [coverKey, setCoverKey] = useState<string | null>(initialCoverKey);
  const [localError, setLocalError] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [insertingImage, setInsertingImage] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const cover = useMediaUrl(coverKey);

  const currentInput = (): PostInput => ({
    title: title.trim(),
    body_html: bodyHtml,
    cover_key: coverKey,
  });

  const titleValid = title.trim().length >= 3;

  const pickCover = async () => {
    setLocalError(null);
    setUploadingCover(true);
    try {
      const compressed = await pickAndCompressImage([16, 9]);
      if (!compressed) return;
      const key = await uploadPostImage(compressed);
      setCoverKey(key);
    } catch (err) {
      setLocalError(errorMessage(err));
    } finally {
      setUploadingCover(false);
    }
  };

  const insertInlineImage = async () => {
    setLocalError(null);
    setInsertingImage(true);
    try {
      const compressed = await pickAndCompressImage();
      if (!compressed) return;
      const key = await uploadPostImage(compressed);
      const url = await getMediaUrl(key);
      editorRef.current?.insertImage(url);
    } catch (err) {
      setLocalError(errorMessage(err));
    } finally {
      setInsertingImage(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {keyboardVisible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ocultar teclado"
          onPress={() => Keyboard.dismiss()}
          style={{
            position: 'absolute',
            right: spacing(4),
            top: insets.top + spacing(2),
            zIndex: 10,
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: softUI.bgCardHover,
          }}
        >
          <Ionicons name="chevron-down" size={18} color={softUI.textPrimary} />
        </Pressable>
      ) : null}

      <ScrollView
        contentContainerStyle={{ padding: spacing(5), gap: spacing(4), paddingBottom: spacing(10) }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {error || localError ? <ErrorBanner message={(error ?? localError) as string} /> : null}

        {coverKey ? (
          <View style={{ gap: spacing(2) }}>
            {cover.url ? (
              <Image source={{ uri: cover.url }} style={{ width: '100%', height: 190, borderRadius: 12 }} contentFit="cover" />
            ) : null}
            <View style={{ flexDirection: 'row', gap: spacing(5) }}>
              <PlainAction icon="image-outline" label={uploadingCover ? 'Subiendo…' : 'Cambiar portada'} onPress={pickCover} disabled={uploadingCover} />
              <PlainAction icon="trash-outline" label="Quitar portada" onPress={() => setCoverKey(null)} />
            </View>
          </View>
        ) : (
          <PlainAction icon="image-outline" label={uploadingCover ? 'Subiendo…' : 'Agregar portada'} onPress={pickCover} disabled={uploadingCover} />
        )}

        <MediumEditor
          ref={editorRef}
          initialTitle={initialTitle}
          initialBodyHtml={initialBodyHtml}
          onChangeTitle={setTitle}
          onChangeBodyHtml={setBodyHtml}
        />

        <PlainAction icon="image-outline" label={insertingImage ? 'Subiendo…' : 'Insertar imagen'} onPress={insertInlineImage} disabled={insertingImage} />
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: spacing(3), padding: spacing(4) }}>
        {secondaryLabel && onSecondary ? (
          <Button
            label={secondaryLabel}
            variant="secondary"
            disabled={!titleValid}
            loading={savingSecondary}
            onPress={() => onSecondary(currentInput())}
            style={{ flex: 1 }}
          />
        ) : null}
        <Button
          label={primaryLabel}
          disabled={!titleValid}
          loading={saving}
          onPress={() => onSubmit(currentInput())}
          style={{ flex: 1 }}
        />
      </View>
    </KeyboardAvoidingView>
  );
}
