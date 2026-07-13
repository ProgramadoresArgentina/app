import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { Body, Button, Input, Screen, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { fonts, spacing } from '@/theme';

export default function Verify() {
  const router = useRouter();
  const { phone, devCode } = useLocalSearchParams<{ phone: string; devCode?: string }>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(60);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const verify = async () => {
    if (code.length !== 6) {
      setError('El código tiene 6 dígitos.');
      return;
    }
    setLoading(true);
    setError(null);

    const { data, error: fnError } = await supabase.functions.invoke<{
      ok: boolean;
      token_hash: string;
      email: string;
    }>('verify-whatsapp-otp', { body: { phone, otp: code } });

    if (fnError || !data?.ok) {
      let msg = 'Código incorrecto o vencido. Revisá y probá de nuevo.';
      try {
        const ctx = await (fnError as any)?.context?.json();
        if (ctx?.error) msg = ctx.error;
      } catch {}
      setError(msg);
      setLoading(false);
      return;
    }

    const { error: sessionError } = await supabase.auth.verifyOtp({
      token_hash: data.token_hash,
      type: 'email',
    });
    setLoading(false);

    if (sessionError) {
      setError('No pudimos crear la sesión. Pedí un nuevo código.');
    }
  };

  const resend = async () => {
    if (!phone || cooldown > 0) return;
    setCooldown(60);
    const { error: fnError } = await supabase.functions.invoke('send-whatsapp-otp', {
      body: { phone },
    });
    if (fnError) setError('No pudimos reenviar el código. Intentá de nuevo.');
  };

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'center', padding: spacing(6), gap: spacing(6) }}
      >
        <View style={{ gap: spacing(2) }}>
          <Title>Revisá tu WhatsApp</Title>
          <Body muted>
            Te enviamos un código de 6 dígitos a {phone}. Puede tardar un minuto.
          </Body>
          {devCode ? (
            <Body style={{ fontFamily: fonts.bodyMedium, color: '#f59e0b' }}>
              [dev] Tu código: {devCode}
            </Body>
          ) : null}
        </View>

        <View style={{ gap: spacing(4) }}>
          <Input
            label="Código"
            placeholder="000000"
            keyboardType="number-pad"
            maxLength={6}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
            error={error ?? undefined}
            autoFocus
            style={{ textAlign: 'center', fontSize: 28, fontFamily: fonts.bodyMedium }}
            onSubmitEditing={() => void verify()}
          />
          <Button label="Verificar" onPress={() => void verify()} loading={loading} />
          <Button
            label={cooldown > 0 ? `Reenviar código (${cooldown}s)` : 'Reenviar código'}
            variant="ghost"
            disabled={cooldown > 0}
            onPress={() => void resend()}
          />
          <Button label="Cambiar número" variant="ghost" onPress={() => router.back()} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
