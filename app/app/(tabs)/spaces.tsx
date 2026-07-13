import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Body,
  Button,
  Centered,
  ErrorBanner,
  Input,
  Tag,
  Title,
} from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import { fonts, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import {
  errorMessage,
  useCreateSpace,
  useJoinSpace,
  useMyMemberships,
  useSpaces,
  type SpaceListItem,
} from '@/features/community/hooks';
import { useUpcomingEvents, useMyRsvps, useToggleRsvp } from '@/features/events/hooks';
import { useMediaUrl } from '@/lib/media';
import type { Event } from '@/lib/types';

// ─── Paleta de gradientes por defecto para eventos sin portada ──────────────
const EVENT_GRADIENTS: [string, string][] = [
  ['#1A3A5C', '#0E4D92'],
  ['#1C3A2A', '#1B7A4B'],
  ['#3A1C1C', '#8B2E2E'],
  ['#2A1C3A', '#6B3FA0'],
  ['#1C2E3A', '#1B6B8B'],
];
function coverGradient(id: string): [string, string] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return EVENT_GRADIENTS[h % EVENT_GRADIENTS.length] ?? EVENT_GRADIENTS[0]!;
}

function EventCoverBg({ coverKey, id }: { coverKey: string | null; id: string }) {
  const { url } = useMediaUrl(coverKey);
  const grad = coverGradient(id);
  if (url) return <Image source={{ uri: url }} style={{ ...absoluteFill }} contentFit="cover" />;
  return <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={absoluteFill} />;
}
const absoluteFill = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };

// ─── Slide de evento ────────────────────────────────────────────────────────
function EventSlide({
  event,
  isNotifying,
  onToggle,
}: {
  event: Event;
  isNotifying: boolean;
  onToggle: () => void;
}) {
  const t = useTheme();
  const starts = new Date(event.starts_at);

  return (
    <View style={{
      width: 280,
      height: 186,
      borderRadius: 16,
      overflow: 'hidden',
      marginRight: spacing(3),
    }}>
      <EventCoverBg coverKey={event.cover_key} id={event.id} />
      {/* Scrim */}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.82)']}
        style={absoluteFill}
      />

      {/* Date badge */}
      <View style={{
        position: 'absolute',
        top: spacing(2),
        right: spacing(2),
        backgroundColor: t.colors.primary,
        borderRadius: 10,
        paddingHorizontal: spacing(2),
        paddingVertical: spacing(1),
        alignItems: 'center',
        minWidth: 44,
      }}>
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 18, color: '#0E1116', lineHeight: 22 }}>
          {format(starts, 'd')}
        </Text>
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 9, color: '#0E1116', textTransform: 'uppercase' }}>
          {format(starts, 'MMM', { locale: es })}
        </Text>
      </View>

      {/* Bottom info */}
      <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: spacing(3), gap: spacing(1) }}>
        <Text style={{ fontFamily: fonts.displayMedium, fontSize: 15, color: '#fff' }} numberOfLines={2}>
          {event.title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
            <Ionicons name={event.is_online ? 'globe-outline' : 'location-outline'} size={12} color="rgba(255,255,255,0.7)" />
            <Text style={{ fontFamily: fonts.body, fontSize: 12, color: 'rgba(255,255,255,0.7)' }} numberOfLines={1}>
              {event.is_online ? 'Online' : event.province ?? 'Presencial'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isNotifying ? 'Cancelar aviso' : 'Avisarme'}
            onPress={onToggle}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              backgroundColor: isNotifying ? t.colors.primary : 'rgba(255,255,255,0.18)',
              borderRadius: 999,
              paddingHorizontal: spacing(2),
              paddingVertical: 4,
            }}
          >
            <Ionicons
              name={isNotifying ? 'notifications' : 'notifications-outline'}
              size={12}
              color={isNotifying ? '#0E1116' : '#fff'}
            />
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 11, color: isNotifying ? '#0E1116' : '#fff' }}>
              {isNotifying ? 'Avisado' : 'Avisarme'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

// ─── Sección de eventos próximos ────────────────────────────────────────────
function EventsSection() {
  const t = useTheme();
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const province = profile?.province;
  const isFiltered = !!(province && province !== 'Argentina');

  const events = useUpcomingEvents(province);
  const rsvpsQuery = useMyRsvps();
  const toggleRsvp = useToggleRsvp();

  const rsvpMap = useMemo(() => {
    const m: Record<string, boolean> = {};
    for (const r of rsvpsQuery.data ?? []) m[r.event_id] = r.notify;
    return m;
  }, [rsvpsQuery.data]);

  const items = events.data ?? [];

  return (
    <View style={{ gap: spacing(2) }}>
      {/* Header row */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing(4) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
          <Text style={{ fontFamily: fonts.displayMedium, fontSize: 18, color: t.colors.text }}>
            Próximos eventos
          </Text>
          {isFiltered ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: t.colors.surface, borderRadius: 8, paddingHorizontal: spacing(2), paddingVertical: 3 }}>
              <Ionicons name="location" size={11} color={t.colors.primary} />
              <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 11, color: t.colors.primary }}>
                {province}
              </Text>
            </View>
          ) : null}
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.push('/events' as never)}>
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.primary }}>
            Ver todos
          </Text>
        </Pressable>
      </View>

      {events.isLoading ? (
        <View style={{ paddingHorizontal: spacing(4), paddingVertical: spacing(3) }}>
          <ActivityIndicator color={t.colors.primary} />
        </View>
      ) : items.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/events/new' as never)}
          style={{
            marginHorizontal: spacing(4),
            backgroundColor: t.colors.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: t.colors.border,
            borderStyle: 'dashed',
            padding: spacing(5),
            alignItems: 'center',
            gap: spacing(2),
          }}
        >
          <Ionicons name="calendar-outline" size={28} color={t.colors.textMuted} />
          <Body muted style={{ fontSize: 14, textAlign: 'center' }}>
            {isFiltered
              ? `Sin eventos en ${province} próximamente.\n¡Creá el primero!`
              : 'No hay eventos próximos.\n¡Creá el primero!'}
          </Body>
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.primary }}>
            + Crear evento
          </Text>
        </Pressable>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: spacing(4), paddingBottom: spacing(1) }}
        >
          {items.map((event) => (
            <EventSlide
              key={event.id}
              event={event}
              isNotifying={rsvpMap[event.id] ?? false}
              onToggle={() => toggleRsvp.mutate({ eventId: event.id, notify: !(rsvpMap[event.id] ?? false) })}
            />
          ))}
          {/* "Ver todos" card */}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/events' as never)}
            style={{
              width: 110,
              height: 186,
              borderRadius: 16,
              backgroundColor: t.colors.surface,
              borderWidth: 1,
              borderColor: t.colors.border,
              alignItems: 'center',
              justifyContent: 'center',
              gap: spacing(2),
            }}
          >
            <Ionicons name="calendar" size={24} color={t.colors.primary} />
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: t.colors.primary, textAlign: 'center' }}>
              Ver{'\n'}todos
            </Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

// ─── SpaceCard ───────────────────────────────────────────────────────────────
function SpaceCard({
  space,
  isMember,
  onEnter,
  onJoin,
  joining,
}: {
  space: SpaceListItem;
  isMember: boolean;
  onEnter: () => void;
  onJoin: () => void;
  joining: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{
      backgroundColor: t.colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: t.colors.border,
      padding: spacing(4),
      gap: spacing(2),
    }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
        <Text style={{ fontFamily: fonts.displayMedium, fontSize: 18, color: t.colors.text, flex: 1 }} numberOfLines={1}>
          {space.title ?? 'Espacio'}
        </Text>
        {space.topic ? <Tag label={space.topic} /> : null}
      </View>
      {space.description ? (
        <Body muted numberOfLines={2}>{space.description}</Body>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Body muted style={{ fontSize: 13 }}>
          {space.member_count === 1 ? '1 miembro' : `${space.member_count} miembros`}
        </Body>
        <Button
          label={isMember ? 'Entrar' : 'Unirme'}
          variant={isMember ? 'secondary' : 'primary'}
          loading={joining}
          onPress={isMember ? onEnter : onJoin}
          style={{ minHeight: 40, paddingVertical: 8 }}
        />
      </View>
    </View>
  );
}

// ─── CreateSpaceModal ────────────────────────────────────────────────────────
function CreateSpaceModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const router = useRouter();
  const createSpace = useCreateSpace();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [topic, setTopic] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setError(null);
    if (title.trim().length < 3) { setError('El título necesita al menos 3 caracteres.'); return; }
    if (!topic.trim()) { setError('Elegí un topic (ej: frontend, ia, carrera).'); return; }
    createSpace.mutate(
      { title: title.trim(), description: description.trim(), topic: topic.trim() },
      {
        onSuccess: (id) => { setTitle(''); setDescription(''); setTopic(''); onClose(); router.push(`/chat/${id}`); },
        onError: (err) => setError(errorMessage(err)),
      }
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000088' }}>
        <View style={{ backgroundColor: t.colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing(5), gap: spacing(4) }}>
          <Title style={{ fontSize: 20 }}>Crear espacio</Title>
          {error ? <ErrorBanner message={error} /> : null}
          <Input label="Título" value={title} onChangeText={setTitle} placeholder="Frontend Argentina" maxLength={80} />
          <Input label="Descripción" value={description} onChangeText={setDescription} placeholder="De qué se habla en este espacio" multiline maxLength={500} />
          <Input label="Topic" value={topic} onChangeText={setTopic} placeholder="frontend" autoCapitalize="none" maxLength={30} />
          <View style={{ flexDirection: 'row', gap: spacing(3) }}>
            <Button label="Cancelar" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button label="Crear" onPress={submit} loading={createSpace.isPending} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ─── Main screen ─────────────────────────────────────────────────────────────
export default function SpacesScreen() {
  const t = useTheme();
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const spaces = useSpaces();
  const memberships = useMyMemberships();
  const joinSpace = useJoinSpace();
  const [topicFilter, setTopicFilter] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const s of spaces.data ?? []) if (s.topic) set.add(s.topic);
    return [...set].sort();
  }, [spaces.data]);

  const filtered = useMemo(
    () => (spaces.data ?? []).filter((s) => !topicFilter || s.topic === topicFilter),
    [spaces.data, topicFilter]
  );

  const handleJoin = (space: SpaceListItem) => {
    setJoinError(null);
    setJoiningId(space.id);
    joinSpace.mutate(space.id, {
      onSuccess: (id) => router.push(`/chat/${id}`),
      onError: (err) => setJoinError(errorMessage(err)),
      onSettled: () => setJoiningId(null),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <PageHeader title="Espacios" />
      {joinError ? <ErrorBanner message={joinError} /> : null}
      {spaces.isError ? (
        <ErrorBanner
          message={`No pudimos cargar los espacios: ${errorMessage(spaces.error)}`}
          onRetry={() => spaces.refetch()}
        />
      ) : null}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: spacing(20), gap: spacing(3) }}
        ListHeaderComponent={
          <View style={{ gap: spacing(4), paddingBottom: spacing(2) }}>
            {/* Events section */}
            <View style={{ paddingTop: spacing(4) }}>
              <EventsSection />
            </View>

            {/* Spaces section header */}
            <View style={{ paddingHorizontal: spacing(4), gap: spacing(3) }}>
              <Text style={{ fontFamily: fonts.displayMedium, fontSize: 18, color: t.colors.text }}>
                Eventos
              </Text>

              {/* Topic filter chips */}
              {topics.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: spacing(2) }}
                >
                  {[null, ...topics].map((topic) => {
                    const active = topicFilter === topic;
                    return (
                      <Pressable
                        key={topic ?? '__all'}
                        accessibilityRole="button"
                        accessibilityLabel={topic ? `Filtrar por ${topic}` : 'Mostrar todos los espacios'}
                        onPress={() => setTopicFilter(topic)}
                        style={{
                          backgroundColor: active ? t.colors.primary : t.colors.surfaceHigh,
                          borderRadius: 999,
                          paddingHorizontal: spacing(3.5),
                          paddingVertical: spacing(1.5),
                        }}
                      >
                        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: active ? '#0E1116' : t.colors.text }}>
                          {topic ?? 'Todos'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>
          </View>
        }
        ListEmptyComponent={
          spaces.isLoading ? (
            <Centered>
              <ActivityIndicator color={t.colors.primary} />
              <Body muted>Cargando espacios…</Body>
            </Centered>
          ) : spaces.isError ? null : (
            <Centered>
              <Title style={{ fontSize: 18 }}>Sin espacios por acá</Title>
              <Body muted style={{ textAlign: 'center' }}>
                {topicFilter
                  ? `Todavía no hay espacios con el topic "${topicFilter}".`
                  : 'Todavía no hay espacios creados. Volvé a pasar más tarde.'}
              </Body>
            </Centered>
          )
        }
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: spacing(4) }}>
            <SpaceCard
              space={item}
              isMember={memberships.data?.has(item.id) ?? false}
              joining={joiningId === item.id}
              onEnter={() => router.push(`/chat/${item.id}`)}
              onJoin={() => handleJoin(item)}
            />
          </View>
        )}
      />

      {profile?.is_global_admin ? (
        <View style={{ position: 'absolute', bottom: spacing(5), left: spacing(4), right: spacing(4) }}>
          <Button label="Crear espacio" onPress={() => setCreating(true)} />
        </View>
      ) : null}

      <CreateSpaceModal visible={creating} onClose={() => setCreating(false)} />
    </View>
  );
}
