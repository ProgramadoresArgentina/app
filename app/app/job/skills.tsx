/**
 * Configuración de búsqueda laboral: el usuario elige las skills (catálogo
 * de trabajo-api) que lo representan, para matchear ofertas futuras.
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { Body, Button, Centered, ErrorBanner, Input, Screen } from '@/components/ui';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import { errorMessage, useUpdateProfile } from '@/features/community/hooks';
import { useJobSkillsCatalog } from '@/features/jobs/hooks';

const ACCENTED = 'áéíóúÁÉÍÓÚñÑüÜ';
const PLAIN = 'aeiouAEIOUnNuU';

function normalize(s: string): string {
  let out = s.toLowerCase();
  for (let i = 0; i < ACCENTED.length; i++) {
    out = out.split(ACCENTED[i]!.toLowerCase()).join(PLAIN[i]!.toLowerCase());
  }
  return out;
}

export default function JobSkillsScreen() {
  const t = useTheme();
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const catalog = useJobSkillsCatalog();
  const updateProfile = useUpdateProfile();

  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<number>>(() => new Set(profile?.job_skill_ids ?? []));
  const [saveError, setSaveError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const items = catalog.data ?? [];
    if (!search.trim()) return items;
    const q = normalize(search.trim());
    return items.filter((s) => normalize(s.name).includes(q));
  }, [catalog.data, search]);

  const toggle = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = () => {
    setSaveError(null);
    updateProfile.mutate(
      { job_skill_ids: Array.from(selected) },
      { onSuccess: () => router.back(), onError: (err) => setSaveError(errorMessage(err)) }
    );
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Configurar búsqueda' }} />
      <View style={{ paddingHorizontal: spacing(5), paddingTop: spacing(3), gap: spacing(3), flex: 1 }}>
        <Body muted style={{ fontSize: 13 }}>
          Elegí las skills que te representan. Cuando llegue una oferta que matchee, te vamos a avisar.
        </Body>

        <Input value={search} onChangeText={setSearch} placeholder="Buscar skill…" autoCapitalize="none" />

        {saveError ? <ErrorBanner message={saveError} /> : null}
        {catalog.isError ? (
          <ErrorBanner message="No pudimos cargar las skills." onRetry={() => void catalog.refetch()} />
        ) : null}

        {catalog.isLoading ? (
          <Centered>
            <ActivityIndicator color={t.colors.primary} />
            <Body muted>Cargando skills…</Body>
          </Centered>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={{ paddingBottom: spacing(24) }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Body muted style={{ textAlign: 'center', marginTop: spacing(6) }}>
                Sin resultados.
              </Body>
            }
            renderItem={({ item }) => {
              const active = selected.has(item.id);
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={item.name}
                  onPress={() => toggle(item.id)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: spacing(3),
                    borderBottomWidth: 1,
                    borderBottomColor: t.colors.border,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 15,
                      color: active ? softUI.accent : t.colors.text,
                    }}
                  >
                    {item.name}
                  </Text>
                  {active ? <Ionicons name="checkmark-circle" size={20} color={softUI.accent} /> : null}
                </Pressable>
              );
            }}
          />
        )}
      </View>

      <View style={{ padding: spacing(4) }}>
        <Button
          label={selected.size > 0 ? `Guardar (${selected.size})` : 'Guardar'}
          onPress={save}
          loading={updateProfile.isPending}
        />
      </View>
    </Screen>
  );
}
