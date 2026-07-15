/**
 * Bottom sheet compartido: backdrop, panel con esquinas redondeadas,
 * handle de arrastre y título opcional con botón de cerrar.
 * Base de NewChatSheet, ChatActionSheet y cualquier sheet futuro.
 */
import React from 'react';
import { Modal, Pressable, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Body } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/theme';

export function BottomSheet({
  visible,
  onClose,
  title,
  children,
  panelStyle,
}: {
  visible: boolean;
  onClose: () => void;
  /** Título centrado con botón de cerrar. Si se omite, solo se muestra el handle. */
  title?: string;
  children: React.ReactNode;
  /** Ajustes del panel (p.ej. minHeight para sheets con listas). */
  panelStyle?: ViewStyle;
}) {
  const t = useTheme();
  return (
    <Modal transparent animationType="slide" visible={visible} onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <Pressable
          accessibilityLabel="Cerrar"
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }}
          onPress={onClose}
        />
        <View
          style={[
            {
              backgroundColor: t.colors.surface,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              paddingBottom: 40,
            },
            panelStyle,
          ]}
        >
          {/* Handle */}
          <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 4 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: t.colors.border }} />
          </View>

          {title ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: spacing(4),
                paddingBottom: spacing(3),
              }}
            >
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Body style={{ fontFamily: fonts.display, fontSize: 17, color: t.colors.text }}>
                  {title}
                </Body>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                onPress={onClose}
                style={{
                  position: 'absolute',
                  right: spacing(4),
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: t.colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="close" size={18} color={t.colors.textMuted} />
              </Pressable>
            </View>
          ) : null}

          {children}
        </View>
      </View>
    </Modal>
  );
}

/** Fila de acción dentro de un sheet: ícono + label, con estado destructivo. */
export function SheetAction({
  icon,
  label,
  onPress,
  disabled,
  destructive,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const t = useTheme();
  const color = destructive ? t.colors.danger : t.colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(3),
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(3.5),
        opacity: disabled ? 0.5 : pressed ? 0.65 : 1,
      })}
    >
      <Ionicons name={icon} size={22} color={color} />
      <Body style={{ color, fontSize: 16 }}>{label}</Body>
    </Pressable>
  );
}

/** Separador fino entre grupos de acciones de un sheet. */
export function SheetDivider() {
  const t = useTheme();
  return <View style={{ height: 1, backgroundColor: t.colors.border, marginVertical: spacing(1) }} />;
}
