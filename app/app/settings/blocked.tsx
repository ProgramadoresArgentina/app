/**
 * Lista de usuarios bloqueados con opción de desbloquear.
 */
import React, { useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { Stack } from 'expo-router';
import { Avatar, Body, Button, Centered, ErrorBanner, Screen, Title } from '@/components/ui';
import { spacing, useTheme } from '@/theme';
import { errorMessage, useBlockedUsers, useUnblockUser } from '@/features/community/hooks';

export default function BlockedUsersScreen() {
  const t = useTheme();
  const blocked = useBlockedUsers();
  const unblock = useUnblockUser();
  const [error, setError] = useState<string | null>(null);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Usuarios bloqueados' }} />
      {error ? <ErrorBanner message={error} /> : null}
      {blocked.isLoading ? (
        <Centered>
          <ActivityIndicator color={t.colors.primary} />
          <Body muted>Cargando…</Body>
        </Centered>
      ) : blocked.isError ? (
        <ErrorBanner
          message={`No pudimos cargar la lista: ${errorMessage(blocked.error)}`}
          onRetry={() => blocked.refetch()}
        />
      ) : (
        <FlatList
          data={blocked.data ?? []}
          keyExtractor={(item) => item.blocked_id}
          contentContainerStyle={{ padding: spacing(4), gap: spacing(2) }}
          ListEmptyComponent={
            <Centered>
              <Title style={{ fontSize: 18 }}>Nadie bloqueado</Title>
              <Body muted style={{ textAlign: 'center' }}>
                Cuando bloquees a alguien va a aparecer acá.
              </Body>
            </Centered>
          }
          renderItem={({ item }) => (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing(3),
                backgroundColor: t.colors.surface,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: t.colors.border,
                padding: spacing(3),
              }}
            >
              <Avatar name={item.profile.display_name} size={42} />
              <View style={{ flex: 1 }}>
                <Body numberOfLines={1}>{item.profile.display_name}</Body>
                {null}
              </View>
              <Button
                label="Desbloquear"
                variant="secondary"
                loading={unblockingId === item.blocked_id && unblock.isPending}
                onPress={() => {
                  setError(null);
                  setUnblockingId(item.blocked_id);
                  unblock.mutate(item.blocked_id, {
                    onError: (err) => setError(errorMessage(err)),
                    onSettled: () => setUnblockingId(null),
                  });
                }}
                style={{ minHeight: 38, paddingVertical: 6, paddingHorizontal: 14 }}
              />
            </View>
          )}
        />
      )}
    </Screen>
  );
}
