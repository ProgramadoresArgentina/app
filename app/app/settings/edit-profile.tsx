/**
 * Edición del perfil propio. Arriba, una vista previa igual al perfil
 * (portada + avatar cuadrado): tocando cada una se cambia la imagen (se suben
 * al instante). Debajo, los datos agrupados en cards: nombre, usuario (fijo),
 * bio con contador, link, rol, provincia y "buscando trabajo".
 * "Guardar cambios" (abajo) se habilita solo si hay cambios; al guardar se
 * queda en la pantalla y avisa con un toast.
 */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui';
import { showToast } from '@/components/Toast';
import { Skeleton } from '@/components/Effects';

const DEFAULT_COVER = require('../../assets/default-cover.jpg');
import { fonts, softUI, spacing } from '@/theme';
import { useSession } from '@/stores/session';
import { useMediaUrl } from '@/lib/media';
import { errorMessage, useUpdateProfile } from '@/features/community/hooks';
import { uploadPublicImage } from '@/features/social/hooks';
import { ARGENTINA_PROVINCES, IT_ROLES } from '@/lib/itRoles';
import { withPickerLoading } from '@/components/PickerLoading';

const BIO_MAX = 300;
const AVATAR = 96;

function Field({
  label,
  hint,
  error,
  right,
  ...input
}: TextInputProps & { label: string; hint?: string; error?: string; right?: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <View style={{ flex: 1 }} />
        {right}
      </View>
      <TextInput
        placeholderTextColor={softUI.textSecondary}
        selectionColor={softUI.textPrimary}
        {...input}
        style={[styles.fieldInput, input.multiline && { minHeight: 72, textAlignVertical: 'top' }, input.style]}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

function Divider() {
  return <View style={styles.divider} />;
}

export default function EditProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useSession((s) => s.profile);
  const updateProfile = useUpdateProfile();
  const currentAvatar = useMediaUrl(profile?.avatar_key);
  const currentCover = useMediaUrl(profile?.cover_key);

  // Últimos valores guardados (al abrir y después de cada "Guardar"): con
  // ellos se calcula si hay cambios pendientes.
  const [initial, setInitial] = useState(() => ({
    displayName: profile?.display_name ?? '',
    bio: profile?.bio ?? '',
    website: profile?.website ?? '',
    role: profile?.tech_stack?.[0] ?? '',
    province: profile?.province ?? '',
  }));
  const [displayName, setDisplayName] = useState(initial.displayName);
  const [bio, setBio] = useState(initial.bio);
  const [website, setWebsite] = useState(initial.website);
  const [role, setRole] = useState(initial.role);
  const [province, setProvince] = useState(initial.province);
  const [sheet, setSheet] = useState<'province' | 'role' | null>(null);
  const [nameError, setNameError] = useState<string | undefined>();

  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [localCover, setLocalCover] = useState<string | null>(null);
  const [uploading, setUploading] = useState<'avatar' | 'cover' | null>(null);

  const dirty =
    displayName !== initial.displayName ||
    bio !== initial.bio ||
    website !== initial.website ||
    role !== initial.role ||
    province !== initial.province;

  const pickImage = async (kind: 'avatar' | 'cover') => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Sin permiso', 'Necesitamos permiso para acceder a tus fotos.');
      return;
    }
    const result = await withPickerLoading(() => ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: kind === 'avatar' ? [1, 1] : [16, 10],
      quality: 0.9,
    }));
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;
    setUploading(kind);
    try {
      const { key } = await uploadPublicImage(asset.uri);
      await updateProfile.mutateAsync(kind === 'avatar' ? { avatar_key: key } : { cover_key: key });
      if (kind === 'avatar') setLocalAvatar(asset.uri);
      else setLocalCover(asset.uri);
      showToast({ title: kind === 'avatar' ? 'Foto actualizada' : 'Portada actualizada', icon: 'checkmark' });
    } catch (err) {
      Alert.alert('No se pudo subir la imagen', errorMessage(err));
    } finally {
      setUploading(null);
    }
  };

  const save = () => {
    setNameError(undefined);
    if (!displayName.trim()) {
      setNameError('El nombre no puede quedar vacío.');
      return;
    }
    const rest = (profile?.tech_stack ?? []).filter((t) => t !== initial.role && t !== role);
    updateProfile.mutate(
      {
        display_name: displayName.trim(),
        bio: bio.trim() || null,
        website: website.trim() || null,
        tech_stack: role ? [role, ...rest] : rest,
        province,
      },
      {
        onSuccess: () => {
          // Se queda en la pantalla: los valores guardados pasan a ser la base.
          const savedVals = { displayName: displayName.trim(), bio: bio.trim(), website: website.trim(), role, province };
          setDisplayName(savedVals.displayName);
          setBio(savedVals.bio);
          setWebsite(savedVals.website);
          setInitial(savedVals);
          Keyboard.dismiss();
          showToast({ title: 'Perfil actualizado', subtitle: 'Así te ve ahora la comunidad.', icon: 'checkmark-circle-outline' });
        },
        onError: (err) => Alert.alert('No se pudo guardar', errorMessage(err)),
      }
    );
  };

  const close = () => {
    if (!dirty) return router.back();
    Alert.alert('Descartar cambios', 'Tenés cambios sin guardar.', [
      { text: 'Seguir editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => router.back() },
    ]);
  };

  if (!profile) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + spacing(4), alignItems: 'center' }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Text style={styles.fieldHint}>No encontramos tu perfil. Volvé a iniciar sesión.</Text>
      </View>
    );
  }

  const coverUri = localCover ?? currentCover.url;
  const avatarUri = localAvatar ?? currentAvatar.url;
  const saving = updateProfile.isPending && !uploading;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Barra superior */}
      <View style={[styles.topBar, { paddingTop: insets.top + spacing(2) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={close} style={styles.round}>
          <Ionicons name="chevron-back" size={22} color={softUI.textPrimary} />
        </Pressable>
        <Text style={styles.title}>Editar perfil</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing(10) }}
      >
        {/* Vista previa: portada + avatar */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cambiar portada"
          onPress={() => void pickImage('cover')}
          disabled={!!uploading}
          style={styles.cover}
        >
          {coverUri ? (
            <Image source={{ uri: coverUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : !localCover && currentCover.isLoading ? (
            <Skeleton style={StyleSheet.absoluteFill} />
          ) : (
            // Sin portada propia: la misma portada por defecto que se ve en el perfil.
            <Image source={DEFAULT_COVER} style={StyleSheet.absoluteFill} contentFit="cover" />
          )}
          <LinearGradient
            colors={[`${softUI.bgMain}00`, `${softUI.bgMain}00`, softUI.bgMain]}
            locations={[0, 0.55, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.coverBadge}>
            {uploading === 'cover' ? (
              <ActivityIndicator size="small" color={softUI.textPrimary} />
            ) : (
              <Ionicons name="image-outline" size={15} color={softUI.textPrimary} />
            )}
            <Text style={styles.coverBadgeText}>{uploading === 'cover' ? 'Subiendo…' : 'Cambiar portada'}</Text>
          </View>
        </Pressable>

        <View style={{ paddingHorizontal: softUI.screenPadding, marginTop: -AVATAR * 0.6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cambiar foto de perfil"
            onPress={() => void pickImage('avatar')}
            disabled={!!uploading}
            style={styles.avatarFrame}
          >
            <Avatar name={displayName || profile.display_name} uri={avatarUri} loading={!localAvatar && currentAvatar.isLoading} size={AVATAR} radius={24} />
            <View style={styles.cameraBadge}>
              {uploading === 'avatar' ? (
                <ActivityIndicator size="small" color={softUI.bgMain} />
              ) : (
                <Ionicons name="camera" size={15} color={softUI.bgMain} />
              )}
            </View>
          </Pressable>

          {/* Datos básicos */}
          <Text style={styles.section}>Sobre vos</Text>
          <View style={styles.card}>
            <Field
              label="Nombre"
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Tu nombre visible"
              maxLength={60}
              error={nameError}
            />
            <Divider />
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Usuario</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.fieldInput, { color: softUI.textSecondary, flex: 1 }]}>@{profile.username}</Text>
                <Ionicons name="lock-closed" size={14} color={softUI.textSecondary} />
              </View>
            </View>
            <Divider />
            <Field
              label="Bio"
              value={bio}
              onChangeText={setBio}
              placeholder="Contale a la comunidad quién sos y en qué andás"
              multiline
              maxLength={BIO_MAX}
              right={<Text style={styles.counter}>{bio.length}/{BIO_MAX}</Text>}
            />
            <Divider />
            <Field
              label="Link"
              value={website}
              onChangeText={setWebsite}
              placeholder="tuportfolio.com o github.com/vos"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={200}
            />
          </View>

          {/* Perfil profesional */}
          <Text style={styles.section}>Perfil profesional</Text>
          <View style={styles.card}>
            <Pressable accessibilityRole="button" onPress={() => setSheet('role')} style={styles.row}>
              <Ionicons name="code-slash" size={18} color={softUI.textSecondary} />
              <Text style={styles.rowLabel}>Rol</Text>
              <Text style={styles.rowValue} numberOfLines={1}>{role || 'Elegir'}</Text>
              <Ionicons name="chevron-forward" size={16} color={softUI.textSecondary} />
            </Pressable>
            <Divider />
            <Pressable accessibilityRole="button" onPress={() => setSheet('province')} style={styles.row}>
              <Ionicons name="location-outline" size={18} color={softUI.textSecondary} />
              <Text style={styles.rowLabel}>Provincia</Text>
              <Text style={styles.rowValue} numberOfLines={1}>{province || 'Elegir'}</Text>
              <Ionicons name="chevron-forward" size={16} color={softUI.textSecondary} />
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={save}
            disabled={!dirty || saving}
            style={[styles.saveBig, (!dirty || saving) && { opacity: 0.4 }]}
          >
            {saving ? <ActivityIndicator color={softUI.bgMain} /> : <Text style={styles.saveBigText}>Guardar cambios</Text>}
          </Pressable>
        </View>
      </ScrollView>

      {/* Selector de rol / provincia */}
      <Modal visible={sheet !== null} animationType="slide" transparent onRequestClose={() => setSheet(null)}>
        <Pressable style={styles.backdrop} onPress={() => setSheet(null)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing(3) }]}>
          <View style={styles.grabber} />
          <Text style={styles.sheetTitle}>{sheet === 'role' ? 'Tu rol' : 'Tu provincia'}</Text>
          <ScrollView contentContainerStyle={{ paddingHorizontal: spacing(4), paddingBottom: spacing(4) }}>
            {sheet === 'role' ? (
              <View style={styles.chips}>
                {IT_ROLES.map((r) => {
                  const sel = role === r;
                  return (
                    <Pressable
                      key={r}
                      accessibilityRole="button"
                      accessibilityState={{ selected: sel }}
                      onPress={() => {
                        setRole(sel ? '' : r);
                        setSheet(null);
                      }}
                      style={[styles.chip, sel && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, sel && { color: softUI.bgMain }]}>{r}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              ARGENTINA_PROVINCES.map((p) => (
                <Pressable
                  key={p}
                  accessibilityRole="button"
                  accessibilityState={{ selected: province === p }}
                  onPress={() => {
                    setProvince(p);
                    setSheet(null);
                  }}
                  style={styles.sheetRow}
                >
                  <Text style={styles.sheetRowText}>{p}</Text>
                  {province === p ? <Ionicons name="checkmark" size={18} color={softUI.textPrimary} /> : null}
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: softUI.bgMain,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(3),
  },
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 18,
    color: softUI.textPrimary,
  },
  cover: {
    height: 180,
    marginHorizontal: spacing(4),
    borderRadius: softUI.radiusCard,
    overflow: 'hidden',
    backgroundColor: softUI.bgCard,
  },
  coverBadge: {
    position: 'absolute',
    top: spacing(3),
    right: spacing(3),
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: spacing(3),
    borderRadius: softUI.radiusPill,
    backgroundColor: `${softUI.bgMain}B3`,
  },
  coverBadgeText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textPrimary,
  },
  avatarFrame: {
    alignSelf: 'flex-start',
    marginLeft: spacing(3),
    padding: 4,
    borderRadius: 28,
    backgroundColor: softUI.bgMain,
  },
  cameraBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: softUI.bgMain,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    letterSpacing: 0.4,
    color: softUI.textSecondary,
    marginTop: spacing(6),
    marginBottom: spacing(2),
    marginLeft: spacing(1),
  },
  card: {
    backgroundColor: softUI.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    overflow: 'hidden',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: softUI.dividerSoft,
    marginLeft: spacing(4),
  },
  field: {
    paddingHorizontal: spacing(4),
    paddingTop: spacing(3),
    paddingBottom: spacing(3),
    gap: 4,
  },
  fieldLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  fieldInput: {
    fontFamily: fonts.body,
    fontSize: 16,
    color: softUI.textPrimary,
    paddingVertical: 4,
  },
  fieldHint: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  fieldError: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.danger,
  },
  counter: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    minHeight: 56,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(2),
  },
  rowLabel: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  rowValue: {
    maxWidth: '50%',
    fontFamily: fonts.body,
    fontSize: 14.5,
    color: softUI.textSecondary,
  },
  saveBig: {
    height: 54,
    marginTop: spacing(8),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBigText: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.bgMain,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: `${softUI.bgMain}B3`,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '72%',
    backgroundColor: softUI.bgCard,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: softUI.bgCardHover,
    marginTop: spacing(2.5),
  },
  sheetTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
    textAlign: 'center',
    marginVertical: spacing(4),
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing(3.5),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: softUI.dividerSoft,
  },
  sheetRowText: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(2),
  },
  chip: {
    height: 38,
    justifyContent: 'center',
    paddingHorizontal: spacing(4),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.bgCardHover,
  },
  chipOn: {
    backgroundColor: softUI.accent,
  },
  chipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textPrimary,
  },
});
