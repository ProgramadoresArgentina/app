/**
 * Búsqueda global: mensajes, personas, grupos/espacios y empleos.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Avatar, Body, Centered, ErrorBanner, Input, Screen, Tag } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/theme';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryClient';
import {
  errorMessage,
  MODALITY_LABELS,
  SENIORITY_LABELS,
  useJoinSpace,
  useMyMemberships,
} from '@/features/community/hooks';
import type { Conversation, Job, Profile, SearchMessageResult } from '@/lib/types';

function useDebounced(value: string, delay = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

type ProfileHit = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key' | 'tech_stack'>;

function SectionHeader({ label }: { label: string }) {
  const t = useTheme();
  return (
    <Text
      style={{
        fontFamily: fonts.display,
        fontSize: 16,
        color: t.colors.text,
        marginTop: spacing(4),
        marginBottom: spacing(2),
      }}
    >
      {label}
    </Text>
  );
}

function Row({
  onPress,
  children,
  accessibilityLabel,
}: {
  onPress: () => void;
  children: React.ReactNode;
  accessibilityLabel: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: t.colors.surface,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: t.colors.border,
        padding: spacing(3),
        marginBottom: spacing(2),
        gap: spacing(1),
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

function SectionState({
  isLoading,
  error,
  empty,
  emptyText,
  onRetry,
}: {
  isLoading: boolean;
  error: unknown;
  empty: boolean;
  emptyText: string;
  onRetry: () => void;
}) {
  const t = useTheme();
  if (isLoading) return <ActivityIndicator color={t.colors.primary} style={{ marginVertical: spacing(2) }} />;
  if (error) return <ErrorBanner message={errorMessage(error)} onRetry={onRetry} />;
  if (empty)
    return (
      <Body muted style={{ marginBottom: spacing(2) }}>
        {emptyText}
      </Body>
    );
  return null;
}

export default function SearchScreen() {
  const t = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());
  const enabled = q.length >= 2;
  const memberships = useMyMemberships();
  const joinSpace = useJoinSpace();
  const [joinError, setJoinError] = useState<string | null>(null);

  const messages = useQuery({
    queryKey: [...queryKeys.search(q), 'messages'] as const,
    enabled,
    queryFn: async (): Promise<SearchMessageResult[]> => {
      const { data, error } = await supabase.rpc('search_messages', { p_query: q, p_limit: 20 });
      if (error) throw error;
      return (data ?? []) as SearchMessageResult[];
    },
  });

  const people = useQuery({
    queryKey: [...queryKeys.search(q), 'people'] as const,
    enabled,
    queryFn: async (): Promise<ProfileHit[]> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_key, tech_stack')
        .or(`username.ilike.%${q.replace(/[%,()]/g, '')}%,display_name.ilike.%${q.replace(/[%,()]/g, '')}%`)
        .limit(15);
      if (error) throw error;
      return (data ?? []) as ProfileHit[];
    },
  });

  const groups = useQuery({
    queryKey: [...queryKeys.search(q), 'groups'] as const,
    enabled,
    queryFn: async (): Promise<Conversation[]> => {
      const { data, error } = await supabase
        .from('conversations')
        .select('*')
        .neq('type', 'dm')
        .eq('is_public', true)   // Los privados solo los ven sus miembros (RLS los oculta igual, pero esto evita exponer info)
        .textSearch('search', q, { type: 'websearch', config: 'spanish' })
        .limit(15);
      if (error) throw error;
      return (data ?? []) as Conversation[];
    },
  });

  const jobs = useQuery({
    queryKey: [...queryKeys.search(q), 'jobs'] as const,
    enabled,
    queryFn: async (): Promise<Job[]> => {
      const { data, error } = await supabase
        .from('jobs')
        .select('*')
        .eq('is_active', true)
        .textSearch('search', q, { type: 'websearch', config: 'spanish' })
        .limit(15);
      if (error) throw error;
      return (data ?? []) as Job[];
    },
  });

  const openConversation = (conv: Conversation) => {
    setJoinError(null);
    const isMember = memberships.data?.has(conv.id) ?? false;
    if (isMember) {
      router.push(`/chat/${conv.id}`);
      return;
    }
    if (conv.is_public) {
      joinSpace.mutate(conv.id, {
        onSuccess: () => router.push(`/chat/${conv.id}`),
        onError: (err) => setJoinError(errorMessage(err)),
      });
      return;
    }
    setJoinError('No sos miembro de esta conversación.');
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Buscar' }} />
      <View style={{ padding: spacing(4) }}>
        <Input
          placeholder="Buscá mensajes, gente, espacios, empleos…"
          value={query}
          onChangeText={setQuery}
          autoFocus
          autoCapitalize="none"
          accessibilityLabel="Campo de búsqueda global"
        />
      </View>

      {joinError ? <ErrorBanner message={joinError} /> : null}

      {!enabled ? (
        <Centered>
          <Body muted style={{ textAlign: 'center' }}>
            Escribí al menos 2 caracteres para buscar en toda la comunidad.
          </Body>
        </Centered>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: spacing(4), paddingBottom: spacing(10) }}
          keyboardShouldPersistTaps="handled"
        >
          <SectionHeader label="Mensajes" />
          <SectionState
            isLoading={messages.isLoading}
            error={messages.error}
            empty={(messages.data?.length ?? 0) === 0}
            emptyText="No hay mensajes que coincidan."
            onRetry={() => messages.refetch()}
          />
          {(messages.data ?? []).map((m) => (
            <Row
              key={m.message_id}
              accessibilityLabel={`Mensaje de ${m.sender_name}`}
              onPress={() => router.push(`/chat/${m.conversation_id}`)}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Body style={{ fontFamily: fonts.bodyMedium }} numberOfLines={1}>
                  {m.conversation_title ?? m.sender_name}
                </Body>
                <Body muted style={{ fontSize: 12 }}>
                  {format(new Date(m.created_at), 'd MMM yyyy', { locale: es })}
                </Body>
              </View>
              <Body muted numberOfLines={2}>
                {m.sender_name}: {m.body}
              </Body>
            </Row>
          ))}

          <SectionHeader label="Personas" />
          <SectionState
            isLoading={people.isLoading}
            error={people.error}
            empty={(people.data?.length ?? 0) === 0}
            emptyText="No encontramos personas con ese nombre."
            onRetry={() => people.refetch()}
          />
          {(people.data ?? []).map((p) => (
            <Row
              key={p.id}
              accessibilityLabel={`Perfil de ${p.display_name}`}
              onPress={() => router.push(`/user/${p.id}`)}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(3) }}>
                <Avatar name={p.display_name} size={38} />
                <View style={{ flex: 1 }}>
                  <Body style={{ fontFamily: fonts.bodyMedium }} numberOfLines={1}>
                    {p.display_name}
                  </Body>
                  {null}
                </View>
              </View>
            </Row>
          ))}

          <SectionHeader label="Grupos y espacios" />
          <SectionState
            isLoading={groups.isLoading}
            error={groups.error}
            empty={(groups.data?.length ?? 0) === 0}
            emptyText="Ningún grupo o espacio coincide."
            onRetry={() => groups.refetch()}
          />
          {(groups.data ?? []).map((c) => {
            const isMember = memberships.data?.has(c.id) ?? false;
            return (
              <Row
                key={c.id}
                accessibilityLabel={`${c.title ?? 'Conversación'}: ${isMember ? 'entrar' : 'unirse'}`}
                onPress={() => openConversation(c)}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
                  <Body style={{ fontFamily: fonts.bodyMedium, flex: 1 }} numberOfLines={1}>
                    {c.title ?? 'Conversación'}
                  </Body>
                  {c.topic ? <Tag label={c.topic} /> : null}
                  <Text
                    style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.primary }}
                  >
                    {isMember ? 'Entrar' : c.is_public ? 'Unirme' : ''}
                  </Text>
                </View>
                {c.description ? (
                  <Body muted numberOfLines={1}>
                    {c.description}
                  </Body>
                ) : null}
              </Row>
            );
          })}

          <SectionHeader label="Empleos" />
          <SectionState
            isLoading={jobs.isLoading}
            error={jobs.error}
            empty={(jobs.data?.length ?? 0) === 0}
            emptyText="No hay ofertas que coincidan."
            onRetry={() => jobs.refetch()}
          />
          {(jobs.data ?? []).map((j) => (
            <Row
              key={j.id}
              accessibilityLabel={`Oferta ${j.title} en ${j.company}`}
              onPress={() => router.push(`/job/${j.id}`)}
            >
              <Body style={{ fontFamily: fonts.bodyMedium }} numberOfLines={1}>
                {j.title}
              </Body>
              <Body muted style={{ fontSize: 13 }}>
                {j.company} · {SENIORITY_LABELS[j.seniority]} · {MODALITY_LABELS[j.modality]}
              </Body>
            </Row>
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}
