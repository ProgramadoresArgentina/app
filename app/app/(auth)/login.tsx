import React, { useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { Body, Button, Screen, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { fonts, spacing, useTheme } from '@/theme';

interface Country {
  name: string;
  flag: string;
  dial: string;
}

const COUNTRIES: Country[] = [
  { name: 'Argentina', flag: '🇦🇷', dial: '+54' },
  { name: 'Bolivia', flag: '🇧🇴', dial: '+591' },
  { name: 'Brasil', flag: '🇧🇷', dial: '+55' },
  { name: 'Chile', flag: '🇨🇱', dial: '+56' },
  { name: 'Colombia', flag: '🇨🇴', dial: '+57' },
  { name: 'Ecuador', flag: '🇪🇨', dial: '+593' },
  { name: 'España', flag: '🇪🇸', dial: '+34' },
  { name: 'México', flag: '🇲🇽', dial: '+52' },
  { name: 'Paraguay', flag: '🇵🇾', dial: '+595' },
  { name: 'Perú', flag: '🇵🇪', dial: '+51' },
  { name: 'Uruguay', flag: '🇺🇾', dial: '+598' },
  { name: 'Venezuela', flag: '🇻🇪', dial: '+58' },
  { name: 'Estados Unidos', flag: '🇺🇸', dial: '+1' },
];

function CountryPicker({
  visible,
  onSelect,
  onClose,
}: {
  visible: boolean;
  onSelect: (c: Country) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const [search, setSearch] = useState('');
  const filtered = COUNTRIES.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.dial.includes(search)
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={onClose} />
        <View style={{ backgroundColor: t.colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 40, maxHeight: '70%' }}>
          <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 8 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: t.colors.border }} />
          </View>
          <Body style={{ fontFamily: fonts.bodyMedium, fontSize: 16, paddingHorizontal: spacing(4), paddingBottom: spacing(2) }}>
            Seleccioná tu país
          </Body>
          <View style={{ paddingHorizontal: spacing(4), paddingBottom: spacing(2) }}>
            <TextInput
              placeholder="Buscar país…"
              placeholderTextColor={t.colors.textMuted}
              value={search}
              onChangeText={setSearch}
              style={{
                backgroundColor: t.colors.surfaceHigh,
                borderRadius: 10,
                paddingHorizontal: spacing(3),
                paddingVertical: spacing(2),
                color: t.colors.text,
                fontFamily: fonts.body,
                fontSize: 15,
              }}
            />
          </View>
          <FlatList
            data={filtered}
            keyExtractor={(c) => c.dial + c.name}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                onPress={() => { onSelect(item); setSearch(''); onClose(); }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing(3),
                  paddingHorizontal: spacing(4),
                  paddingVertical: spacing(3),
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Text style={{ fontSize: 24 }}>{item.flag}</Text>
                <Body style={{ flex: 1 }}>{item.name}</Body>
                <Body muted style={{ fontFamily: fonts.bodyMedium }}>{item.dial}</Body>
              </Pressable>
            )}
          />
        </View>
      </View>
    </Modal>
  );
}

export default function Login() {
  const t = useTheme();
  const router = useRouter();
  const [country, setCountry] = useState<Country>(COUNTRIES[0]!); // Argentina por defecto
  const [phone, setPhone] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const sendOtp = async () => {
    const local = phone.trim().replace(/\s+/g, '');
    setError(null);

    if (!/^\d{6,14}$/.test(local)) {
      setError('Ingresá tu número sin el código de país (ej: 9 11 1234 5678).');
      return;
    }

    const full = `${country.dial}${local}`;
    setLoading(true);
    const { data, error: fnError } = await supabase.functions.invoke<{ ok: boolean; _dev_code?: string }>(
      'send-whatsapp-otp',
      { body: { phone: full } },
    );
    setLoading(false);

    if (fnError || !data?.ok) {
      let msg = 'No pudimos enviarte el código. Verificá el número.';
      try {
        const ctx = await (fnError as any)?.context?.json();
        if (ctx?.error) msg = ctx.error;
      } catch {}
      setError(msg);
      return;
    }

    router.push({ pathname: '/(auth)/verify', params: { phone: full, devCode: data._dev_code ?? '' } });
  };

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'center', padding: spacing(6), gap: spacing(6) }}
      >
        <View style={{ gap: spacing(2) }}>
          <Body style={{ fontSize: 44 }}>🧉</Body>
          <Title style={{ fontSize: 32 }}>Programadores{'\n'}Argentina</Title>
          <Body muted>La comunidad IT más grande del Argentina, ahora en tu bolsillo.</Body>
        </View>

        <View style={{ gap: spacing(4) }}>
          {/* Label */}
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.textMuted }}>
            Tu número de WhatsApp
          </Text>

          {/* Selector de país + input */}
          <View style={{ flexDirection: 'row', gap: spacing(2) }}>
            <Pressable
              onPress={() => setPickerOpen(true)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing(1.5),
                backgroundColor: t.colors.surface,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: error ? t.colors.danger : t.colors.border,
                paddingHorizontal: spacing(3),
                paddingVertical: spacing(3),
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text style={{ fontSize: 20 }}>{country.flag}</Text>
              <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 15, color: t.colors.text }}>
                {country.dial}
              </Text>
              <Ionicons name="chevron-down" size={14} color={t.colors.textMuted} />
            </Pressable>

            <TextInput
              placeholder="9 11 1234 5678"
              placeholderTextColor={t.colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              onSubmitEditing={() => void sendOtp()}
              style={{
                flex: 1,
                backgroundColor: t.colors.surface,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: error ? t.colors.danger : t.colors.border,
                paddingHorizontal: spacing(3),
                paddingVertical: spacing(3),
                color: t.colors.text,
                fontFamily: fonts.body,
                fontSize: 16,
              }}
            />
          </View>

          {error ? (
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.colors.danger, marginTop: -spacing(2) }}>
              {error}
            </Text>
          ) : null}

          <Button label="Enviarme el código por WhatsApp" onPress={() => void sendOtp()} loading={loading} />
          <Body muted style={{ fontSize: 12, textAlign: 'center' }}>
            Te mandamos un código de 6 dígitos por WhatsApp. Sin contraseñas.
          </Body>
        </View>
      </KeyboardAvoidingView>

      <CountryPicker
        visible={pickerOpen}
        onSelect={setCountry}
        onClose={() => setPickerOpen(false)}
      />
    </Screen>
  );
}
