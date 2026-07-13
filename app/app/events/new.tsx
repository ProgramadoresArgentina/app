import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Body, Button, ErrorBanner, Input, Screen, Title } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/theme';
import { invokeFunction } from '@/lib/supabase';
import { compressImage } from '@/lib/media';
import { ARGENTINA_PROVINCES } from '@/lib/itRoles';
import { useCreateEvent } from '@/features/events/hooks';

interface UploadUrlResponse {
  storage_key: string;
  upload_url: string;
}

function Label({ children }: { children: string }) {
  const t = useTheme();
  return (
    <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.textMuted, marginBottom: 4 }}>
      {children}
    </Text>
  );
}

function parseDateTime(date: string, time: string): Date | null {
  const [d, m, y] = date.split('/').map(Number);
  const [h, min] = time.split(':').map(Number);
  if (!d || !m || !y || h === undefined || min === undefined) return null;
  const dt = new Date(y, m - 1, d, h, min);
  if (isNaN(dt.getTime())) return null;
  return dt;
}

export default function NewEventScreen() {
  const t = useTheme();
  const router = useRouter();
  const createEvent = useCreateEvent();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [isOnline, setIsOnline] = useState(false);
  const [province, setProvince] = useState<string>('');
  const [provinceOpen, setProvinceOpen] = useState(false);
  const [location, setLocation] = useState('');
  const [link, setLink] = useState('');
  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [coverKey, setCoverKey] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const pickCover = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
    });
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;
    setUploadingCover(true);
    try {
      const compressed = await compressImage(asset.uri);
      const { storage_key, upload_url } = await invokeFunction<UploadUrlResponse>(
        'get-upload-url',
        { scope: 'event', mime: compressed.mime, bytes: compressed.bytes, ext: compressed.ext }
      );
      await FileSystem.uploadAsync(upload_url, compressed.uri, {
        httpMethod: 'PUT',
        headers: { 'Content-Type': compressed.mime },
      });
      setCoverKey(storage_key);
      setCoverUri(asset.uri);
    } catch {
      setSubmitError('No pudimos subir la imagen. Intentá de nuevo.');
    } finally {
      setUploadingCover(false);
    }
  };

  const formatDateInput = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    let out = digits;
    if (digits.length > 4) out = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    else if (digits.length > 2) out = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    return out;
  };

  const formatTimeInput = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    if (digits.length > 2) return `${digits.slice(0, 2)}:${digits.slice(2)}`;
    return digits;
  };

  const submit = () => {
    setSubmitError(null);
    const errs: Record<string, string> = {};
    if (title.trim().length < 3) errs.title = 'El título necesita al menos 3 caracteres.';
    const startsAt = parseDateTime(date, time);
    if (!startsAt) errs.date = 'Usá el formato DD/MM/AAAA y HH:MM.';
    else if (startsAt < new Date()) errs.date = 'El evento debe ser en el futuro.';
    if (!isOnline && !province) errs.province = 'Elegí la provincia del evento.';
    if (isOnline && link.trim() && !/^https?:\/\/.+/.test(link.trim()))
      errs.link = 'El link debe empezar con http:// o https://';
    setErrors(errs);
    if (Object.keys(errs).length > 0 || !startsAt) return;

    createEvent.mutate(
      {
        title: title.trim(),
        description: description.trim() || undefined,
        starts_at: startsAt.toISOString(),
        is_online: isOnline,
        province: isOnline ? null : province || null,
        location: !isOnline && location.trim() ? location.trim() : undefined,
        link: isOnline && link.trim() ? link.trim() : undefined,
        cover_key: coverKey ?? null,
      },
      {
        onSuccess: () => router.back(),
        onError: (err) => setSubmitError(err.message),
      }
    );
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Crear evento' }} />
      <ScrollView
        contentContainerStyle={{ padding: spacing(5), gap: spacing(4), paddingBottom: spacing(12) }}
        keyboardShouldPersistTaps="handled"
      >
        {submitError ? <ErrorBanner message={submitError} /> : null}

        {/* Cover photo */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Agregar foto de portada"
          onPress={() => void pickCover()}
          style={{
            height: 180,
            borderRadius: 16,
            backgroundColor: t.colors.surface,
            borderWidth: 1,
            borderColor: t.colors.border,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {coverUri ? (
            <Image source={{ uri: coverUri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          ) : uploadingCover ? (
            <ActivityIndicator color={t.colors.primary} />
          ) : (
            <View style={{ alignItems: 'center', gap: spacing(2) }}>
              <Ionicons name="image-outline" size={32} color={t.colors.textMuted} />
              <Body muted style={{ fontSize: 13 }}>Agregar portada (opcional)</Body>
            </View>
          )}
        </Pressable>

        {/* Title */}
        <Input
          label="Título del evento"
          value={title}
          onChangeText={setTitle}
          placeholder="Meetup Frontend Argentina"
          maxLength={120}
          error={errors.title}
        />

        {/* Date and time on the same row */}
        <View style={{ flexDirection: 'row', gap: spacing(3) }}>
          <View style={{ flex: 2 }}>
            <Input
              label="Fecha"
              value={date}
              onChangeText={(v) => setDate(formatDateInput(v))}
              placeholder="31/12/2026"
              keyboardType="numeric"
              maxLength={10}
              error={errors.date}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Hora"
              value={time}
              onChangeText={(v) => setTime(formatTimeInput(v))}
              placeholder="19:00"
              keyboardType="numeric"
              maxLength={5}
            />
          </View>
        </View>

        {/* Online toggle */}
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: t.colors.surface,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: isOnline ? t.colors.primary : t.colors.border,
          paddingHorizontal: spacing(3),
          paddingVertical: spacing(3),
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
            <Ionicons name={isOnline ? 'globe-outline' : 'location-outline'} size={20} color={isOnline ? t.colors.primary : t.colors.textMuted} />
            <Body style={{ fontFamily: fonts.bodyMedium }}>
              {isOnline ? 'Evento online' : 'Evento presencial'}
            </Body>
          </View>
          <Switch
            value={isOnline}
            onValueChange={setIsOnline}
            trackColor={{ false: t.colors.border, true: t.colors.primary }}
            thumbColor="#fff"
          />
        </View>

        {isOnline ? (
          <Input
            label="Link del evento"
            value={link}
            onChangeText={setLink}
            placeholder="https://meet.google.com/..."
            autoCapitalize="none"
            keyboardType="url"
            error={errors.link}
          />
        ) : (
          <>
            {/* Province picker */}
            <View style={{ gap: spacing(1.5) }}>
              <Label>Provincia</Label>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Seleccionar provincia del evento"
                onPress={() => setProvinceOpen(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: t.colors.surface,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: errors.province ? t.colors.danger : t.colors.border,
                  paddingHorizontal: spacing(3),
                  paddingVertical: spacing(3),
                }}
              >
                <Body style={{ color: province ? t.colors.text : t.colors.textMuted }}>
                  {province || 'Seleccioná la provincia'}
                </Body>
                <Ionicons name="chevron-down" size={18} color={t.colors.textMuted} />
              </Pressable>
              {errors.province ? (
                <Body style={{ fontSize: 12, color: t.colors.danger }}>{errors.province}</Body>
              ) : null}
            </View>

            <Input
              label="Dirección (opcional)"
              value={location}
              onChangeText={setLocation}
              placeholder="Av. Corrientes 1234, CABA"
              maxLength={200}
            />
          </>
        )}

        {/* Description */}
        <Input
          label="Descripción (opcional)"
          value={description}
          onChangeText={setDescription}
          placeholder="¿De qué se trata el evento? ¿Qué van a aprender?"
          multiline
          numberOfLines={4}
          style={{ minHeight: 100, textAlignVertical: 'top' }}
          maxLength={2000}
        />

        <Button label="Publicar evento" onPress={submit} loading={createEvent.isPending} />
      </ScrollView>

      <Modal
        visible={provinceOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setProvinceOpen(false)}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000088' }}>
          <View style={{ backgroundColor: t.colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '70%' }}>
            <View style={{ padding: spacing(4), borderBottomWidth: 1, borderBottomColor: t.colors.border }}>
              <Body style={{ fontFamily: fonts.bodyMedium, textAlign: 'center' }}>Provincia del evento</Body>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {ARGENTINA_PROVINCES.map((p) => (
                <Pressable
                  key={p}
                  accessibilityRole="button"
                  onPress={() => { setProvince(p); setProvinceOpen(false); }}
                  style={{
                    paddingHorizontal: spacing(4),
                    paddingVertical: spacing(3),
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderBottomWidth: 1,
                    borderBottomColor: t.colors.border,
                  }}
                >
                  <Body>{p}</Body>
                  {province === p ? <Ionicons name="checkmark" size={18} color={t.colors.primary} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
