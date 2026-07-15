/**
 * Barra de búsqueda compartida: lupa, input y botón de limpiar.
 * `tone` elige el fondo según dónde vive: sobre el fondo de pantalla
 * usa surface; dentro de un sheet/card usa background (contraste invertido).
 */
import React from 'react';
import { Pressable, TextInput, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fonts, spacing, useTheme } from '@/theme';

export function SearchBar({
  value,
  onChangeText,
  placeholder = 'Buscar',
  tone = 'surface',
  style,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  tone?: 'surface' | 'background';
  style?: ViewStyle;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: tone === 'surface' ? t.colors.surface : t.colors.background,
          borderRadius: 10,
          paddingHorizontal: spacing(3),
          paddingVertical: spacing(1.5),
        },
        style,
      ]}
    >
      <Ionicons name="search" size={16} color={t.colors.textMuted} />
      <TextInput
        placeholder={placeholder}
        placeholderTextColor={t.colors.textMuted}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize="none"
        style={{
          flex: 1,
          marginLeft: spacing(2),
          fontSize: 15,
          color: t.colors.text,
          fontFamily: fonts.body,
          paddingVertical: 4,
        }}
      />
      {value.length > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Limpiar búsqueda" onPress={() => onChangeText('')}>
          <Ionicons name="close-circle" size={16} color={t.colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}
