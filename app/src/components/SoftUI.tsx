/**
 * "Dark soft UI" — primitivas para las pantallas de Perfil y Configuración.
 * Paleta fija (no sigue el theme claro/oscuro del resto de la app):
 * fondo casi negro, cards gris carbón agrupadas, acento lima puntual.
 * Ver softUI en src/theme.
 */
import React from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, softUI } from '@/theme';

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

export function SoftScreen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[{ flex: 1, backgroundColor: softUI.bgMain, paddingTop: insets.top }, style]}>
      {children}
    </View>
  );
}

/** Header compacto e integrado al fondo, con botón circular opcional a cada lado. */
export function SoftHeader({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <SoftCircleButton icon="chevron-back" onPress={onBack} accessibilityLabel="Volver" />
      ) : (
        <View style={styles.circleButtonPlaceholder} />
      )}
      <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
      {right ?? <View style={styles.circleButtonPlaceholder} />}
    </View>
  );
}

export function SoftCircleButton({
  icon,
  onPress,
  accessibilityLabel,
}: {
  icon: IoniconsName;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.circleButton, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Ionicons name={icon} size={17} color={softUI.textPrimary} />
    </Pressable>
  );
}

/** Título muted sobre un grupo de cards. */
export function SoftSectionLabel({ children }: { children: string }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

/** Card que agrupa filas, con separadores casi invisibles entre ellas. */
export function SoftCard({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.card, style]}>
      {items.map((child, i) => (
        <React.Fragment key={i}>
          {child}
          {i < items.length - 1 ? <View style={styles.divider} /> : null}
        </React.Fragment>
      ))}
    </View>
  );
}

/** Fila estándar dentro de un SoftCard: ícono a la izquierda, contenido flexible, acción a la derecha. */
export function SoftRow({
  icon,
  label,
  subtitle,
  onPress,
  right,
  danger,
}: {
  icon?: IoniconsName;
  label: string;
  subtitle?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  danger?: boolean;
}) {
  const content = (
    <View style={[styles.row, { opacity: onPress === undefined ? 1 : undefined }]}>
      {icon ? (
        <Ionicons
          name={icon}
          size={17}
          color={danger ? softUI.danger : softUI.iconMuted}
          style={styles.rowIcon}
        />
      ) : null}
      <View style={styles.rowContent}>
        <Text style={[styles.rowLabel, danger && { color: softUI.danger }]} numberOfLines={1}>
          {label}
        </Text>
        {subtitle ? <Text style={styles.rowSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={16} color={softUI.iconMuted} /> : null)}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: pressed ? softUI.bgCardHover : 'transparent' })}
    >
      {content}
    </Pressable>
  );
}

export function SoftInput({
  label,
  error,
  style,
  ...rest
}: TextInputProps & { label?: string; error?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={styles.inputLabel}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={softUI.textSecondary}
        style={[styles.input, error && { borderColor: softUI.danger }, style]}
        {...rest}
      />
      {error ? <Text style={styles.inputError}>{error}</Text> : null}
    </View>
  );
}

export function SoftTag({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.tag, selected && styles.tagSelected]}
    >
      <Text style={[styles.tagLabel, selected && styles.tagLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

export function SoftSwitch({ value, onValueChange }: { value: boolean; onValueChange: (v: boolean) => void }) {
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      trackColor={{ false: 'rgba(255,255,255,0.12)', true: softUI.accent }}
      thumbColor={value ? softUI.bgMain : softUI.textPrimary}
      ios_backgroundColor="rgba(255,255,255,0.12)"
    />
  );
}

/** Pill de acción final: ancho completo, fondo blanco, alineada al padding lateral. */
export function SoftPillButton({
  label,
  onPress,
  icon,
  tintColor = '#0B0B0D',
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: IoniconsName;
  tintColor?: string;
  loading?: boolean;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [styles.pill, { opacity: pressed || loading ? 0.75 : 1 }, style]}
    >
      {icon ? <Ionicons name={icon} size={18} color={tintColor} style={{ marginRight: 8 }} /> : null}
      <Text style={[styles.pillLabel, { color: tintColor }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: softUI.screenPadding,
    paddingTop: 8,
    paddingBottom: 12,
  },
  headerTitle: {
    fontFamily: fonts.displayMedium,
    fontSize: 16,
    color: softUI.textPrimary,
  },
  circleButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleButtonPlaceholder: {
    width: 32,
    height: 32,
  },
  sectionLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: softUI.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
    marginTop: 20,
  },
  card: {
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    borderWidth: 1,
    borderColor: softUI.borderSoft,
    overflow: 'hidden',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: softUI.dividerSoft,
    marginLeft: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: softUI.rowHeight,
    paddingHorizontal: 14,
  },
  rowIcon: {
    marginRight: 12,
    width: 18,
  },
  rowContent: {
    flex: 1,
    justifyContent: 'center',
  },
  rowLabel: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
  rowSubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
    marginTop: 1,
  },
  pill: {
    height: 48,
    borderRadius: softUI.radiusPill,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: softUI.screenPadding,
  },
  pillLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
  },
  inputLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  input: {
    backgroundColor: softUI.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: softUI.borderSoft,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    minHeight: 46,
    color: softUI.textPrimary,
    fontFamily: fonts.body,
  },
  inputError: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.danger,
  },
  tag: {
    backgroundColor: softUI.bgCard,
    borderWidth: 1,
    borderColor: softUI.borderSoft,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  tagSelected: {
    backgroundColor: softUI.accent,
    borderColor: softUI.accent,
  },
  tagLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  tagLabelSelected: {
    color: '#0B0B0D',
  },
});
