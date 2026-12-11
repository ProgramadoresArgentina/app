/**
 * Primitivas de UI compartidas. Todas consumen el tema (dark/light) y la
 * tipografía definida en src/theme.
 */
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import { Skeleton } from '@/components/Effects';

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[{ flex: 1, backgroundColor: t.colors.background, paddingTop: insets.top }, style]}>
      {children}
    </View>
  );
}

export function Title({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  const t = useTheme();
  return (
    <Text style={[{ fontFamily: fonts.display, fontSize: 24, color: t.colors.text }, style]}>
      {children}
    </Text>
  );
}

export function Body({
  children,
  muted,
  style,
  numberOfLines,
}: {
  children: React.ReactNode;
  muted?: boolean;
  style?: TextStyle;
  numberOfLines?: number;
}) {
  const t = useTheme();
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        { fontFamily: fonts.body, fontSize: 15, color: muted ? t.colors.textMuted : t.colors.text },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const bg =
    variant === 'primary'
      ? t.colors.primary
      : variant === 'danger'
        ? t.colors.danger
        : variant === 'secondary'
          ? t.colors.surfaceHigh
          : 'transparent';
  const fg =
    variant === 'primary'
      ? softUI.bgMain
      : variant === 'danger'
        ? softUI.textPrimary
        : variant === 'ghost'
        ? t.colors.primary
        : t.colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 16, color: fg }}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label?: string; error?: string }) {
  const t = useTheme();
  const { label, error, style, ...rest } = props;
  return (
    <View style={{ gap: spacing(1.5) }}>
      {label ? (
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.textMuted }}>
          {label}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={t.colors.textMuted}
        style={[
          styles.input,
          {
            backgroundColor: t.colors.surface,
            color: t.colors.text,
            borderColor: error ? t.colors.danger : t.colors.border,
            fontFamily: fonts.body,
          },
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.colors.danger }}>{error}</Text>
      ) : null}
    </View>
  );
}

/** Avatar con iniciales como fallback (el avatar real requiere URL firmada). */
export function Avatar({
  name,
  uri,
  size = 44,
  radius,
  loading = false,
}: {
  name: string;
  uri?: string | null;
  size?: number;
  /** Radio de las esquinas; por defecto, círculo. */
  radius?: number;
  /** La URL todavía se está resolviendo: muestra el skeleton. */
  loading?: boolean;
}) {
  const t = useTheme();
  const r = radius ?? size / 2;
  const [imgFailed, setImgFailed] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
    setLoaded(false);
  }, [uri]);

  const initials = name
    .split(' ')
    .filter((w): w is string => typeof w === 'string' && w.length > 0 && /\p{L}/u.test(w[0] ?? ''))
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const box = { width: size, height: size, borderRadius: r };

  if (loading && !uri) {
    return <Skeleton style={box} />;
  }

  if (uri && !imgFailed) {
    return (
      <View style={[box, { overflow: 'hidden' }]}>
        {!loaded ? <Skeleton style={[box, { position: 'absolute', left: 0, top: 0 }]} /> : null}
        <Image
          source={{ uri }}
          style={box}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
          onLoad={() => setLoaded(true)}
          onError={() => setImgFailed(true)}
        />
      </View>
    );
  }
  return (
    <View
      style={{
        ...box,
        backgroundColor: t.colors.surfaceHigh,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: size * 0.38, color: t.colors.text }}>
        {initials || '?'}
      </Text>
    </View>
  );
}

export function Tag({ label }: { label: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        backgroundColor: t.colors.surfaceHigh,
        borderRadius: 999,
        paddingHorizontal: spacing(3),
        paddingVertical: spacing(1),
      }}
    >
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: t.colors.text }}>
        {label}
      </Text>
    </View>
  );
}

/** Mensaje de error visible y accionable. */
export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={{
        backgroundColor: `${t.colors.danger}22`,
        borderColor: t.colors.danger,
        borderWidth: 1,
        borderRadius: softUI.radiusCard,
        padding: spacing(4),
        margin: spacing(4),
        gap: spacing(2),
      }}
    >
      <Body style={{ color: t.colors.danger }}>{message}</Body>
      {onRetry ? <Button label="Reintentar" variant="ghost" onPress={onRetry} /> : null}
    </View>
  );
}

/** Banner informativo discreto (p.ej. estado offline). */
export function InfoBanner({ icon, message }: { icon?: React.ReactNode; message: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(2),
        backgroundColor: t.colors.surfaceLow,
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(2),
      }}
    >
      {icon}
      <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.colors.textMuted }}>
        {message}
      </Text>
    </View>
  );
}

export function Centered({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing(6), gap: spacing(3) }}>{children}</View>;
}

const styles = StyleSheet.create({
  button: {
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  input: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    minHeight: 48,
  },
});
