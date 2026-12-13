/**
 * Crear evento — formulario pensado para completarse rápido, sin tipear
 * fechas a mano:
 *
 *  1. Portada (opcional) + título grande + descripción, en una sola card.
 *  2. Cuándo: tira de días (próximos 60), horarios cada 30 min y duración.
 *     Resumen legible abajo ("Viernes 19 de diciembre · 19:00–21:00").
 *  3. Dónde: Presencial / Online. Presencial arranca con la provincia de tu
 *     perfil; online pide el link.
 *  CTA fija abajo; se habilita cuando lo obligatorio está completo.
 *
 * La portada se sube con uploadPublicImage (scope 'avatar' → visible para
 * cualquier autenticado). El scope 'event' que se usaba antes no existe en
 * get-upload-url y la subida fallaba.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showToast } from '@/components/Toast';
import { useCreateEvent, useEvent, useUpdateEvent } from '@/features/events/hooks';
import { useMediaUrl } from '@/lib/media';
import { uploadPublicImage } from '@/features/social/hooks';
import { ARGENTINA_PROVINCES } from '@/lib/itRoles';
import { useSession } from '@/stores/session';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import { withPickerLoading } from '@/components/PickerLoading';

const DAYS_AHEAD = 60;
const DURATIONS = [
  { minutes: 60, label: '1 h' },
  { minutes: 90, label: '1 h 30' },
  { minutes: 120, label: '2 h' },
  { minutes: 180, label: '3 h' },
  { minutes: 240, label: '4 h' },
];
// 07:00 → 23:30 cada 30 minutos
const TIMES = Array.from({ length: 34 }, (_, i) => 7 * 60 + i * 30);

function hhmm(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function SectionTitle({ icon, children }: { icon: React.ComponentProps<typeof Ionicons>['name']; children: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Ionicons name={icon} size={16} color={softUI.textSecondary} />
      <Text style={styles.sectionTitle}>{children}</Text>
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.chip, selected && styles.chipOn, disabled && { opacity: 0.3 }]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export default function NewEventScreen() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useSession((s) => s.profile);
  const createEvent = useCreateEvent();
  const updateEvent = useUpdateEvent();
  // Con ?id= edita ese evento (solo su creador).
  const { id: editId } = useLocalSearchParams<{ id?: string }>();
  const isEdit = !!editId;
  const editing = useEvent(editId);
  const saving = createEvent.isPending || updateEvent.isPending;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const today = useMemo(() => startOfDay(new Date()), []);
  const days = useMemo(
    () => Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i)),
    [today]
  );
  const [dayIdx, setDayIdx] = useState(0);
  const [startMin, setStartMin] = useState(19 * 60);
  const [duration, setDuration] = useState(120);
  const [isOnline, setIsOnline] = useState(false);
  const [province, setProvince] = useState<string>(
    profile?.province && profile.province !== 'Argentina' ? profile.province : ''
  );
  const [provinceOpen, setProvinceOpen] = useState(false);
  const [location, setLocation] = useState('');
  const [link, setLink] = useState('');
  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [coverKey, setCoverKey] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [triedSubmit, setTriedSubmit] = useState(false);
  const savedCover = useMediaUrl(coverUri ? null : coverKey);
  const coverPreview = coverUri ?? savedCover.url ?? null;

  // Edición: cargar los datos del evento una sola vez.
  const prefilled = useRef(false);
  useEffect(() => {
    const e = editing.data;
    if (!e || prefilled.current) return;
    prefilled.current = true;
    const s = new Date(e.starts_at);
    setTitle(e.title);
    setDescription(e.description ?? '');
    const idx = days.findIndex((d) => d.getTime() === startOfDay(s).getTime());
    if (idx >= 0) setDayIdx(idx);
    const mins = s.getHours() * 60 + s.getMinutes();
    setStartMin(TIMES.reduce((best, m) => (Math.abs(m - mins) < Math.abs(best - mins) ? m : best), TIMES[0]!));
    if (e.ends_at) {
      const dur = Math.round((new Date(e.ends_at).getTime() - s.getTime()) / 60_000);
      setDuration(DURATIONS.reduce((best, d) => (Math.abs(d.minutes - dur) < Math.abs(best - dur) ? d.minutes : best), 120));
    }
    setIsOnline(e.is_online);
    if (e.province) setProvince(e.province);
    setLocation(e.location ?? '');
    setLink(e.link ?? '');
    setCoverKey(e.cover_key ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing.data]);

  const day = days[dayIdx]!;
  const isToday = dayIdx === 0;
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const startsAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(startMin / 60), startMin % 60);
  const endsAt = new Date(startsAt.getTime() + duration * 60_000);

  // Si elegís hoy y el horario ya pasó, saltá al próximo disponible.
  useEffect(() => {
    if (isToday && startMin <= nowMin) {
      const next = TIMES.find((m) => m > nowMin);
      if (next !== undefined) setStartMin(next);
      else setDayIdx(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayIdx]);

  // Centra el horario elegido en la tira.
  const timesRef = useRef<FlatList<number>>(null);
  useEffect(() => {
    const i = TIMES.indexOf(startMin);
    if (i >= 0) setTimeout(() => timesRef.current?.scrollToIndex({ index: i, viewPosition: 0.5, animated: true }), 50);
  }, [startMin]);

  const errors = {
    title: title.trim().length < 3 ? 'Ponele un título (mínimo 3 letras).' : null,
    when: startsAt <= new Date() ? 'Elegí un horario que todavía no haya pasado.' : null,
    province: !isOnline && !province ? 'Elegí la provincia.' : null,
    link:
      isOnline && link.trim() && !/^https?:\/\/.+/i.test(link.trim())
        ? 'El link tiene que empezar con http:// o https://'
        : null,
  };
  const valid = !errors.title && !errors.when && !errors.province && !errors.link && !uploadingCover;

  const pickCover = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setSubmitError('Necesitamos permiso para acceder a tus fotos.');
      return;
    }
    const result = await withPickerLoading(() => ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
    }));
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;
    setCoverUri(asset.uri);
    setUploadingCover(true);
    setSubmitError(null);
    try {
      const { key } = await uploadPublicImage(asset.uri);
      setCoverKey(key);
    } catch {
      setCoverUri(null);
      setSubmitError('No pudimos subir la portada. Probá de nuevo.');
    } finally {
      setUploadingCover(false);
    }
  };

  const submit = () => {
    setTriedSubmit(true);
    setSubmitError(null);
    if (!valid) return;
    const input = {
        title: title.trim(),
        description: description.trim() || undefined,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        is_online: isOnline,
        province: isOnline ? null : province || null,
        location: !isOnline && location.trim() ? location.trim() : undefined,
        link: isOnline && link.trim() ? link.trim() : undefined,
        cover_key: coverKey ?? null,
    };
    const opts = {
      onSuccess: () => {
        showToast({ title: isEdit ? 'Evento actualizado' : 'Evento publicado', subtitle: title.trim(), icon: 'calendar' as const });
        router.back();
      },
      onError: (err: Error) => setSubmitError(err.message),
    };
    if (isEdit && editId) updateEvent.mutate({ id: editId, ...input }, opts);
    else createEvent.mutate(input, opts);
  };

  const summary = `${capitalize(format(startsAt, "EEEE d 'de' MMMM", { locale: es }))} · ${hhmm(startMin)}–${format(endsAt, 'HH:mm')}`;

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Barra superior */}
      <View style={[styles.topBar, { paddingTop: insets.top + spacing(2) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancelar" onPress={() => router.back()} style={styles.round}>
          <Ionicons name="close" size={22} color={softUI.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle}>{isEdit ? 'Editar evento' : 'Nuevo evento'}</Text>
        <View style={{ width: 44 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: spacing(4), paddingBottom: spacing(6), gap: spacing(6) }}
        >
          {submitError ? <Text style={[styles.error, { color: t.colors.danger }]}>{submitError}</Text> : null}

          {/* 1 · Qué */}
          <View style={styles.card}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={coverPreview ? 'Cambiar portada' : 'Agregar portada'}
              onPress={() => void pickCover()}
              style={styles.cover}
            >
              {coverPreview ? (
                <Image source={{ uri: coverPreview }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : null}
              <View style={styles.coverPill}>
                {uploadingCover ? (
                  <ActivityIndicator size="small" color={softUI.textPrimary} />
                ) : (
                  <Ionicons name="image-outline" size={16} color={softUI.textPrimary} />
                )}
                <Text style={styles.coverPillText}>
                  {uploadingCover ? 'Subiendo…' : coverPreview ? 'Cambiar portada' : 'Agregar portada'}
                </Text>
              </View>
            </Pressable>
            <View style={{ padding: spacing(4), gap: spacing(2) }}>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Nombre del evento"
                placeholderTextColor={softUI.textSecondary}
                selectionColor={softUI.textPrimary}
                maxLength={120}
                style={styles.titleInput}
                accessibilityLabel="Nombre del evento"
              />
              {triedSubmit && errors.title ? <Text style={[styles.error, { color: t.colors.danger }]}>{errors.title}</Text> : null}
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="¿De qué se trata? ¿Para quién es?"
                placeholderTextColor={softUI.textSecondary}
                selectionColor={softUI.textPrimary}
                multiline
                maxLength={2000}
                style={styles.descInput}
                accessibilityLabel="Descripción"
              />
            </View>
          </View>

          {/* 2 · Cuándo */}
          <View style={{ gap: spacing(3) }}>
            <SectionTitle icon="calendar-outline">Cuándo</SectionTitle>
            <FlatList
              horizontal
              data={days}
              keyExtractor={(d) => d.toISOString()}
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -spacing(4) }}
              contentContainerStyle={{ paddingHorizontal: spacing(4), gap: spacing(2) }}
              renderItem={({ item, index }) => {
                const sel = index === dayIdx;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: sel }}
                    accessibilityLabel={format(item, "EEEE d 'de' MMMM", { locale: es })}
                    onPress={() => setDayIdx(index)}
                    style={[styles.day, sel && styles.dayOn]}
                  >
                    <Text style={[styles.dayWeek, sel && styles.dayTextOn]}>
                      {index === 0 ? 'Hoy' : index === 1 ? 'Mañ' : capitalize(format(item, 'EEE', { locale: es }).replace('.', ''))}
                    </Text>
                    <Text style={[styles.dayNum, sel && styles.dayTextOn]}>{item.getDate()}</Text>
                    <Text style={[styles.dayMonth, sel && styles.dayTextOn]}>{format(item, 'MMM', { locale: es }).replace('.', '')}</Text>
                  </Pressable>
                );
              }}
            />

            <Text style={styles.fieldLabel}>Empieza</Text>
            <FlatList
              ref={timesRef}
              horizontal
              data={TIMES}
              keyExtractor={(m) => String(m)}
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -spacing(4) }}
              contentContainerStyle={{ paddingHorizontal: spacing(4), gap: spacing(2) }}
              getItemLayout={(_, i) => ({ length: 72 + spacing(2), offset: spacing(4) + i * (72 + spacing(2)), index: i })}
              onScrollToIndexFailed={() => undefined}
              renderItem={({ item }) => (
                <Chip
                  label={hhmm(item)}
                  selected={item === startMin}
                  disabled={isToday && item <= nowMin}
                  onPress={() => setStartMin(item)}
                />
              )}
            />

            <Text style={styles.fieldLabel}>Duración</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
              {DURATIONS.map((d) => (
                <Chip key={d.minutes} label={d.label} selected={duration === d.minutes} onPress={() => setDuration(d.minutes)} />
              ))}
            </View>

            <View style={styles.summary}>
              <Ionicons name="time-outline" size={18} color={softUI.textPrimary} />
              <Text style={styles.summaryText}>{summary}</Text>
            </View>
            {errors.when ? <Text style={[styles.error, { color: t.colors.danger }]}>{errors.when}</Text> : null}
          </View>

          {/* 3 · Dónde */}
          <View style={{ gap: spacing(3) }}>
            <SectionTitle icon="location-outline">Dónde</SectionTitle>
            <View style={styles.segment}>
              {[
                { online: false, label: 'Presencial', icon: 'people-outline' as const },
                { online: true, label: 'Online', icon: 'videocam-outline' as const },
              ].map((o) => {
                const sel = isOnline === o.online;
                return (
                  <Pressable
                    key={o.label}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sel }}
                    onPress={() => setIsOnline(o.online)}
                    style={[styles.segmentItem, sel && styles.segmentOn]}
                  >
                    <Ionicons name={o.icon} size={17} color={sel ? softUI.bgMain : softUI.textPrimary} />
                    <Text style={[styles.segmentText, sel && { color: softUI.bgMain }]}>{o.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {isOnline ? (
              <View style={styles.inputRow}>
                <Ionicons name="link-outline" size={18} color={softUI.textSecondary} />
                <TextInput
                  value={link}
                  onChangeText={setLink}
                  placeholder="Link de la llamada o del streaming"
                  placeholderTextColor={softUI.textSecondary}
                  selectionColor={softUI.textPrimary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={styles.inlineInput}
                />
              </View>
            ) : (
              <View style={styles.card}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Elegir provincia"
                  onPress={() => setProvinceOpen(true)}
                  style={[styles.inputRow, styles.inputRowFlat]}
                >
                  <Ionicons name="map-outline" size={18} color={softUI.textSecondary} />
                  <Text style={[styles.inlineInput, { color: province ? softUI.textPrimary : softUI.textSecondary }]}>
                    {province || 'Provincia'}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color={softUI.textSecondary} />
                </Pressable>
                <View style={styles.divider} />
                <View style={[styles.inputRow, styles.inputRowFlat]}>
                  <Ionicons name="navigate-outline" size={18} color={softUI.textSecondary} />
                  <TextInput
                    value={location}
                    onChangeText={setLocation}
                    placeholder="Lugar o dirección (opcional)"
                    placeholderTextColor={softUI.textSecondary}
                    selectionColor={softUI.textPrimary}
                    maxLength={200}
                    style={styles.inlineInput}
                  />
                </View>
              </View>
            )}
            {(triedSubmit && errors.province) || errors.link ? (
              <Text style={[styles.error, { color: t.colors.danger }]}>{errors.province ?? errors.link}</Text>
            ) : null}
          </View>
        </ScrollView>

        {/* CTA fija */}
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing(3)) }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isEdit ? 'Guardar cambios' : 'Publicar evento'}
            accessibilityState={{ disabled: !valid || saving }}
            disabled={saving}
            onPress={submit}
            style={[styles.cta, { opacity: valid ? 1 : 0.45 }]}
          >
            {saving ? (
              <ActivityIndicator color={softUI.bgMain} />
            ) : (
              <Text style={styles.ctaText}>{isEdit ? 'Guardar cambios' : 'Publicar evento'}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* Selector de provincia */}
      <Modal visible={provinceOpen} animationType="slide" transparent onRequestClose={() => setProvinceOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setProvinceOpen(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom }]} onPress={() => undefined}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Provincia del evento</Text>
            <ScrollView>
              {ARGENTINA_PROVINCES.map((p) => (
                <Pressable
                  key={p}
                  accessibilityRole="button"
                  accessibilityState={{ selected: province === p }}
                  onPress={() => {
                    setProvince(p);
                    setProvinceOpen(false);
                  }}
                  style={styles.sheetRow}
                >
                  <Text style={styles.sheetRowText}>{p}</Text>
                  {province === p ? <Ionicons name="checkmark" size={18} color={softUI.textPrimary} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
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
  topTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
  },
  card: {
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    overflow: 'hidden',
  },
  cover: {
    aspectRatio: 16 / 9,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: `${softUI.bgMain}B3`,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(3.5),
    paddingVertical: spacing(2),
  },
  coverPillText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textPrimary,
  },
  titleInput: {
    fontFamily: fonts.display,
    fontSize: 24,
    color: softUI.textPrimary,
    padding: 0,
  },
  descInput: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: softUI.textPrimary,
    minHeight: 60,
    padding: 0,
    textAlignVertical: 'top',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
  },
  fieldLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textSecondary,
    marginTop: spacing(1),
  },
  day: {
    width: 58,
    paddingVertical: spacing(2.5),
    borderRadius: 18,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    gap: 1,
  },
  dayOn: {
    backgroundColor: softUI.accent,
  },
  dayWeek: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  dayNum: {
    fontFamily: fonts.display,
    fontSize: 20,
    color: softUI.textPrimary,
  },
  dayMonth: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: softUI.textSecondary,
  },
  dayTextOn: {
    color: softUI.bgMain,
  },
  chip: {
    minWidth: 72,
    height: 40,
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing(3),
  },
  chipOn: {
    backgroundColor: softUI.accent,
  },
  chipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  chipTextOn: {
    color: softUI.bgMain,
    fontFamily: fonts.bodyBold,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    backgroundColor: softUI.bgCard,
    borderRadius: 16,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
    marginTop: spacing(1),
  },
  summaryText: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusPill,
    padding: 4,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: softUI.radiusPill,
  },
  segmentOn: {
    backgroundColor: softUI.accent,
  },
  segmentText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    backgroundColor: softUI.bgCard,
    borderRadius: 16,
    paddingHorizontal: spacing(4),
    minHeight: 52,
  },
  inputRowFlat: {
    borderRadius: 0,
    backgroundColor: 'transparent',
  },
  inlineInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textPrimary,
    paddingVertical: spacing(3),
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: softUI.dividerSoft,
    marginLeft: spacing(4) + 18 + spacing(3),
  },
  error: {
    fontFamily: fonts.body,
    fontSize: 13,
  },
  footer: {
    paddingHorizontal: spacing(4),
    paddingTop: spacing(3),
    backgroundColor: softUI.bgMain,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: softUI.borderSoft,
  },
  cta: {
    height: 54,
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.bgMain,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: `${softUI.bgMain}B3`,
  },
  sheet: {
    backgroundColor: softUI.bgCard,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '70%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: softUI.bgCardHover,
    marginTop: spacing(2),
  },
  sheetTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textPrimary,
    textAlign: 'center',
    paddingVertical: spacing(3),
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing(5),
    paddingVertical: spacing(3.5),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: softUI.dividerSoft,
  },
  sheetRowText: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textPrimary,
  },
});
