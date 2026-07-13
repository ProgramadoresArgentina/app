import React, { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { Body, Button, Centered, Screen, Title } from '@/components/ui';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/theme';

export default function JoinByInvite() {
  const t = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { code } = useLocalSearchParams<{ code: string }>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    let active = true;
    (async () => {
      const { data, error: err } = await supabase.rpc('join_via_invite', { p_code: code });
      if (!active) return;
      if (err || !data) {
        setError('La invitación no es válida o ya venció. Pedile un link nuevo a quien te invitó.');
        return;
      }
      void qc.invalidateQueries({ queryKey: queryKeys.chats });
      router.replace(`/chat/${data as string}`);
    })();
    return () => {
      active = false;
    };
  }, [code, qc, router]);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Invitación' }} />
      <Centered>
        {error ? (
          <>
            <Title>Ups</Title>
            <Body muted style={{ textAlign: 'center' }}>
              {error}
            </Body>
            <Button label="Volver" onPress={() => router.back()} />
          </>
        ) : (
          <>
            <ActivityIndicator color={t.colors.primary} size="large" />
            <Body muted>Sumándote al grupo…</Body>
          </>
        )}
      </Centered>
    </Screen>
  );
}
