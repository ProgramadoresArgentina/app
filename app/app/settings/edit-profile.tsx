/**
 * Edición del perfil propio: nombre, bio, stack y foto.
 * El username es inmutable (identidad pública). Dark soft UI — ver src/components/SoftUI.
 */
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/ui';
import { BackButton } from '@/components/PageHeader';
import {
  SoftCard,
  SoftHeader,
  SoftInput,
  SoftPillButton,
  SoftRow,
  SoftScreen,
  SoftSectionLabel,
  SoftSwitch,
  SoftTag,
} from '@/components/SoftUI';
import { fonts, softUI } from '@/theme';
import { useSession } from '@/stores/session';
import { invokeFunction } from '@/lib/supabase';
import { compressImage, useMediaUrl } from '@/lib/media';
import { errorMessage, useUpdateProfile } from '@/features/community/hooks';
import { IT_ROLES, ARGENTINA_PROVINCES } from '@/lib/itRoles';

interface UploadUrlResponse {
  storage_key: string;
  upload_url: string;
}

export default function EditProfileScreen() {
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const updateProfile = useUpdateProfile();
  const currentAvatar = useMediaUrl(profile?.avatar_key);

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [role, setRole] = useState<string | null>(profile?.tech_stack?.[0] ?? null);
  const [province, setProvince] = useState<string>(profile?.province ?? '');
  const [provincePickerOpen, setProvincePickerOpen] = useState(false);
  const [lookingForWork, setLookingForWork] = useState(profile?.looking_for_work ?? false);
  const [website, setWebsite] = useState(profile?.website ?? '');
  const [localAvatarUri, setLocalAvatarUri] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | undefined>(undefined);

  const pickAvatar = async () => {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Necesitamos permiso para acceder a tus fotos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
    });
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;

    setUploadingAvatar(true);
    try {
      const compressed = await compressImage(asset.uri);
      const { storage_key, upload_url } = await invokeFunction<UploadUrlResponse>(
        'get-upload-url',
        { scope: 'avatar', mime: compressed.mime, bytes: compressed.bytes, ext: compressed.ext }
      );
      const upload = await FileSystem.uploadAsync(upload_url, compressed.uri, {
        httpMethod: 'PUT',
        headers: { 'Content-Type': compressed.mime },
      });
      if (upload.status < 200 || upload.status >= 300) {
        throw new Error(`La subida falló (HTTP ${upload.status}).`);
      }
      await updateProfile.mutateAsync({ avatar_key: storage_key });
      setLocalAvatarUri(compressed.uri);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const save = () => {
    setError(null);
    setNameError(undefined);
    if (displayName.trim().length < 1) {
      setNameError('El nombre no puede quedar vacío.');
      return;
    }
    updateProfile.mutate(
      {
        display_name: displayName.trim(),
        bio: bio.trim() || null,
        tech_stack: role ? [role] : [],
        province,
        looking_for_work: lookingForWork,
        website: website.trim() || null,
      },
      {
        onSuccess: () => router.back(),
        onError: (err) => setError(errorMessage(err)),
      }
    );
  };

  if (!profile) {
    return (
      <SoftScreen>
        <Stack.Screen options={{ headerShown: false }} />
        <SoftHeader title="Editar perfil" />
        <BackButton onPress={() => router.back()} />
        <Text style={{ padding: softUI.screenPadding, color: softUI.danger, fontFamily: fonts.body }}>
          No encontramos tu perfil. Volvé a iniciar sesión.
        </Text>
      </SoftScreen>
    );
  }

  return (
    <SoftScreen>
      <Stack.Screen options={{ headerShown: false }} />
      <SoftHeader title="Editar perfil" />
      <BackButton onPress={() => router.back()} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: softUI.screenPadding, paddingBottom: 32, gap: 20 }}
        keyboardShouldPersistTaps="handled"
      >
        {error ? (
          <View style={{
            backgroundColor: `${softUI.danger}1A`,
            borderWidth: 1,
            borderColor: softUI.danger,
            borderRadius: softUI.radiusCard,
            padding: 14,
          }}>
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: softUI.danger }}>{error}</Text>
          </View>
        ) : null}

        <View style={{ alignItems: 'center', gap: 10 }}>
          <Avatar
            name={profile.display_name}
            uri={localAvatarUri ?? currentAvatar.url}
            size={92}
          />
          <Pressable accessibilityRole="button" onPress={pickAvatar} disabled={uploadingAvatar}>
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13.5, color: softUI.accent }}>
              {uploadingAvatar ? 'Subiendo…' : 'Cambiar foto'}
            </Text>
          </Pressable>
        </View>

        <View style={{ gap: 6 }}>
          <SoftInput
            label="Usuario"
            value={`@${profile.username}`}
            editable={false}
            style={{ opacity: 0.55 }}
            accessibilityLabel="Nombre de usuario, no editable"
          />
          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: softUI.textSecondary }}>
            El nombre de usuario no se puede cambiar.
          </Text>
        </View>

        <SoftInput
          label="Nombre"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Tu nombre visible"
          maxLength={60}
          error={nameError}
        />

        <SoftInput
          label="Portfolio o link"
          value={website}
          onChangeText={setWebsite}
          placeholder="tuportfolio.com o github.com/vos"
          autoCapitalize="none"
          keyboardType="url"
          maxLength={200}
        />

        <SoftInput
          label="Bio"
          value={bio}
          onChangeText={setBio}
          placeholder="Contale a la comunidad quién sos"
          multiline
          numberOfLines={4}
          style={{ minHeight: 90, textAlignVertical: 'top' }}
          maxLength={300}
        />

        <View style={{ gap: 10 }}>
          <SoftSectionLabel>Tu rol</SoftSectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -12 }}>
            {IT_ROLES.map((r) => (
              <SoftTag
                key={r}
                label={r}
                selected={role === r}
                onPress={() => setRole(role === r ? null : r)}
              />
            ))}
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <SoftSectionLabel>Tu provincia</SoftSectionLabel>
          <SoftCard style={{ marginTop: -12 }}>
            <SoftRow
              icon="location-outline"
              label={province || 'Seleccioná tu provincia'}
              onPress={() => setProvincePickerOpen(true)}
            />
          </SoftCard>
        </View>

        <Modal
          visible={provincePickerOpen}
          animationType="slide"
          transparent
          onRequestClose={() => setProvincePickerOpen(false)}
        >
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000099' }}>
            <View style={{ backgroundColor: softUI.bgMain, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '70%' }}>
              <View style={{ padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: softUI.dividerSoft }}>
                <Text style={{ fontFamily: fonts.displayMedium, fontSize: 15, color: softUI.textPrimary, textAlign: 'center' }}>
                  Seleccioná tu provincia
                </Text>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled">
                {ARGENTINA_PROVINCES.map((p) => (
                  <Pressable
                    key={p}
                    accessibilityRole="button"
                    onPress={() => { setProvince(p); setProvincePickerOpen(false); }}
                    style={{
                      paddingHorizontal: softUI.screenPadding,
                      paddingVertical: 14,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: softUI.dividerSoft,
                    }}
                  >
                    <Text style={{ fontFamily: fonts.body, fontSize: 14.5, color: softUI.textPrimary }}>{p}</Text>
                    {province === p ? <Ionicons name="checkmark" size={18} color={softUI.accent} /> : null}
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </View>
        </Modal>

        <SoftSectionLabel>Visibilidad</SoftSectionLabel>
        <SoftCard style={{ marginTop: -12 }}>
          <SoftRow
            icon="briefcase-outline"
            label="Buscando trabajo"
            subtitle="Aparecerá un ícono en tu perfil"
            right={<SoftSwitch value={lookingForWork} onValueChange={setLookingForWork} />}
          />
        </SoftCard>

        <SoftPillButton
          label="Guardar cambios"
          onPress={save}
          loading={updateProfile.isPending}
          style={{ marginHorizontal: 0, marginTop: 8 }}
        />
      </ScrollView>
    </SoftScreen>
  );
}
