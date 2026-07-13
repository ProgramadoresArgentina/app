import React, { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { Body, Button, Input, Screen } from '@/components/ui';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { fonts, spacing, useTheme } from '@/theme';
import type { Profile } from '@/lib/types';

type Candidate = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key'>;

export default function NewGroup() {
  const t = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<Map<string, Candidate>>(new Map());
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const handle = setTimeout(async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_key')
        .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
        .neq('id', userId ?? '')
        .limit(15);
      setResults((data as Candidate[]) ?? []);
    }, 300);
    return () => clearTimeout(handle);
  }, [query, userId]);

  const toggle = (candidate: Candidate) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(candidate.id)) next.delete(candidate.id);
      else next.set(candidate.id, candidate);
      return next;
    });
  };

  const create = async () => {
    if (title.trim().length < 1) {
      setError('El grupo necesita un nombre.');
      return;
    }
    setError(null);
    setCreating(true);
    const { data, error: err } = await supabase.rpc('create_group', {
      p_title: title.trim(),
      p_description: description.trim() || null,
      p_member_ids: [...selected.keys()],
      p_is_public: isPublic,
    });
    setCreating(false);
    if (err || !data) {
      Alert.alert('Error', err?.message ?? 'No pudimos crear el grupo.');
      return;
    }
    void qc.invalidateQueries({ queryKey: queryKeys.chats });
    router.dismissAll();
    router.push(`/chat/${data as string}`);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Nuevo grupo' }} />
      <View style={{ padding: spacing(4), gap: spacing(3), flex: 1 }}>
        <Input label="Nombre del grupo" placeholder="Ej: Sub30 organizando meetup" value={title} onChangeText={setTitle} error={error ?? undefined} />
        <Input label="Descripción (opcional)" placeholder="¿De qué va el grupo?" value={description} onChangeText={setDescription} />

        {/* Visibilidad */}
        <Pressable
          onPress={() => setIsPublic((v) => !v)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: t.colors.surface,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: t.colors.border,
            paddingHorizontal: spacing(4),
            paddingVertical: spacing(3),
            gap: spacing(3),
          }}
        >
          <Ionicons
            name={isPublic ? 'earth-outline' : 'lock-closed-outline'}
            size={20}
            color={t.colors.text}
          />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 15, color: t.colors.text }}>
              {isPublic ? 'Grupo público' : 'Grupo privado'}
            </Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 12, color: t.colors.textMuted, marginTop: 2 }}>
              {isPublic
                ? 'Aparece en búsquedas, cualquiera puede unirse'
                : 'Solo visible para miembros, no aparece en búsquedas'}
            </Text>
          </View>
          <Switch
            value={isPublic}
            onValueChange={setIsPublic}
            trackColor={{ true: t.colors.primary, false: t.colors.border }}
            thumbColor="#fff"
          />
        </Pressable>

        {selected.size > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
            {[...selected.values()].map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                accessibilityLabel={`Quitar a ${c.display_name}`}
                onPress={() => toggle(c)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing(1),
                  backgroundColor: t.colors.surfaceHigh,
                  borderRadius: 999,
                  paddingHorizontal: spacing(3),
                  paddingVertical: spacing(1),
                }}
              >
                <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.text }}>
                  {c.display_name} ✕
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Input placeholder="Buscar gente para sumar…" autoCapitalize="none" value={query} onChangeText={setQuery} />

        <FlatList
          data={results}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1 }}
          renderItem={({ item }) => {
            const isSelected = selected.has(item.id);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${isSelected ? 'Quitar' : 'Agregar'} a ${item.display_name}`}
                onPress={() => toggle(item)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing(3),
                  paddingVertical: spacing(2),
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <KeyAvatar name={item.display_name} avatarKey={item.avatar_key} size={42} />
                <View style={{ flex: 1 }}>
                  <Body style={{ fontFamily: fonts.bodyMedium }}>{item.display_name}</Body>
                  {null}
                </View>
                <Ionicons
                  name={isSelected ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={isSelected ? t.colors.primary : t.colors.textMuted}
                />
              </Pressable>
            );
          }}
        />

        <Button
          label={selected.size > 0 ? `Crear grupo (${selected.size} miembros)` : 'Crear grupo'}
          onPress={() => void create()}
          loading={creating}
        />
      </View>
    </Screen>
  );
}
