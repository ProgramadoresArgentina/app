/**
 * Crear grupo: nombre, descripción, visibilidad y selección múltiple de
 * miembros sobre la lista completa de la comunidad (con búsqueda).
 * Mismo lenguaje visual tech que el resto de la app (PageHeader + lima).
 */
import React, { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';

import { Body, Input } from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import { SearchBar } from '@/components/SearchBar';
import { SelectedUserChips, UserRow } from '@/features/community/components/UserRow';
import { useCommunityUsers, type CommunityUser } from '@/features/community/useCommunityUsers';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';

function SectionLabel({ children }: { children: string }) {
  const t = useTheme();
  return (
    <Text
      style={{
        fontFamily: fonts.pixel,
        fontSize: 9,
        color: t.colors.textMuted,
        textTransform: 'uppercase',
        letterSpacing: 1,
      }}
    >
      {children}
    </Text>
  );
}

export default function NewGroup() {
  const t = useTheme();
  const isSubscriber = useSession((s) => s.profile?.is_subscriber ?? false);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [selected, setSelected] = useState<Map<string, CommunityUser>>(new Map());
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { query, setQuery, users, isSearch, searching, loading, loadMore } =
    useCommunityUsers(true);

  const toggle = (candidate: CommunityUser) => {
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

  const listHeader = (
    <View style={{ paddingHorizontal: spacing(4), paddingTop: spacing(4), gap: spacing(3) }}>
      <Input
        label="Nombre del grupo"
        placeholder="Ej: Sub30 organizando meetup"
        value={title}
        onChangeText={setTitle}
        error={error ?? undefined}
      />
      <Input
        label="Descripción (opcional)"
        placeholder="¿De qué va el grupo?"
        value={description}
        onChangeText={setDescription}
      />

      {/* Visibilidad */}
      <Pressable
        onPress={() => setIsPublic((v) => !v)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: t.colors.surface,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: isPublic ? `${softUI.accent}55` : softUI.borderSoft,
          paddingHorizontal: spacing(4),
          paddingVertical: spacing(3),
          gap: spacing(3),
        }}
      >
        <Ionicons
          name={isPublic ? 'earth-outline' : 'lock-closed-outline'}
          size={20}
          color={isPublic ? softUI.accent : t.colors.text}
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
          trackColor={{ true: t.colors.action, false: t.colors.border }}
          thumbColor={isPublic ? softUI.bgMain : softUI.textPrimary}
        />
      </Pressable>

      <SectionLabel>{`Miembros · ${selected.size}`}</SectionLabel>
      <SelectedUserChips users={[...selected.values()]} onRemove={toggle} />
      <SearchBar
        value={query}
        onChangeText={setQuery}
        placeholder="Buscá gente para sumar…"
      />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <PageHeader title="Nuevo grupo" onBack={() => router.back()} />
      {!isSubscriber ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2), marginHorizontal: spacing(4), marginBottom: spacing(3), padding: spacing(3.5), borderRadius: 16, backgroundColor: softUI.bgCard }}>
          <Ionicons name="lock-closed" size={16} color={softUI.textSecondary} />
          <Body muted style={{ flex: 1, fontSize: 13.5 }}>Crear grupos es para suscriptores.</Body>
        </View>
      ) : null}

      <FlatList
        data={users}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={listHeader}
        onEndReachedThreshold={0.3}
        onEndReached={loadMore}
        renderItem={({ item }) => {
          const isSelected = selected.has(item.id);
          return (
            <UserRow
              user={item}
              accessibilityLabel={`${isSelected ? 'Quitar' : 'Agregar'} a ${item.display_name}`}
              onPress={() => toggle(item)}
              right={
                <Ionicons
                  name={isSelected ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={isSelected ? softUI.accent : t.colors.textMuted}
                />
              }
            />
          );
        }}
        ListFooterComponent={
          loading && !isSearch ? (
            <ActivityIndicator style={{ paddingVertical: spacing(3) }} color={softUI.accent} />
          ) : null
        }
        ListEmptyComponent={
          loading ? null : (
            <View style={{ padding: spacing(6), alignItems: 'center' }}>
              <Body muted style={{ textAlign: 'center' }}>
                {isSearch
                  ? searching ? 'Buscando…' : 'No encontramos a nadie con ese nombre.'
                  : 'No hay usuarios disponibles.'}
              </Body>
            </View>
          )
        }
        contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}
      />

      {/* CTA fija abajo */}
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: t.colors.background,
          borderTopWidth: 1,
          borderTopColor: softUI.borderSoft,
          paddingHorizontal: spacing(4),
          paddingTop: spacing(3),
          paddingBottom: insets.bottom + spacing(3),
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Crear grupo"
          onPress={() => void create()}
          disabled={creating || !isSubscriber}
          style={({ pressed }) => ({
            backgroundColor: softUI.accent,
            borderRadius: 12,
            minHeight: 50,
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: spacing(2),
            opacity: creating ? 0.7 : pressed ? 0.85 : 1,
          })}
        >
          {creating ? (
            <ActivityIndicator color={softUI.bgMain} />
          ) : (
            <>
              <Ionicons name="people" size={16} color={softUI.bgMain} />
              <Text
                style={{
                  fontFamily: fonts.pixel,
                  fontSize: 12,
                  letterSpacing: 0.5,
                  textTransform: 'uppercase',
                  color: softUI.bgMain,
                }}
              >
                {selected.size > 0 ? `Crear grupo (${selected.size})` : 'Crear grupo'}
              </Text>
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}
