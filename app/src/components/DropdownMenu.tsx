/**
 * Menú dropdown compartido (anclado arriba a la derecha), estilo
 * "tres puntos". Cierra al tocar afuera.
 */
import React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Body } from '@/components/ui';
import { spacing, useTheme } from '@/theme';

export interface DropdownItem {
  label: string;
  onPress: () => void;
  /** Pinta el item en rojo (acciones tipo cerrar sesión / eliminar). */
  destructive?: boolean;
  /** Item visible pero no tocable (con `hint` explicando por qué). */
  disabled?: boolean;
  hint?: string;
}

export function DropdownMenu({
  visible,
  onClose,
  top,
  items,
  fullWidth = false,
}: {
  visible: boolean;
  onClose: () => void;
  /** Distancia desde el borde superior de la pantalla al menú. */
  top: number;
  items: DropdownItem[];
  /** Ocupa todo el ancho de la pantalla (con padding lateral) en vez de anclarse a la derecha. */
  fullWidth?: boolean;
}) {
  const t = useTheme();
  if (!visible) return null;
  return (
    <Modal transparent animationType="none" visible onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose}>
        <View
          style={{
            position: 'absolute',
            top,
            right: fullWidth ? spacing(5) : spacing(2),
            ...(fullWidth ? { left: spacing(5) } : { minWidth: 210 }),
            backgroundColor: t.colors.surface,
            borderRadius: 10,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.18,
            shadowRadius: 10,
            elevation: 10,
            overflow: 'hidden',
          }}
        >
          {items.map((item, i) => (
            <React.Fragment key={item.label}>
              {i > 0 ? <View style={{ height: 1, backgroundColor: t.colors.border }} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !!item.disabled }}
                accessibilityHint={item.hint}
                disabled={item.disabled}
                onPress={() => {
                  onClose();
                  item.onPress();
                }}
                style={({ pressed }) => ({
                  paddingHorizontal: spacing(4),
                  paddingVertical: spacing(3.5),
                  opacity: item.disabled ? 0.45 : pressed ? 0.6 : 1,
                })}
              >
                <Body style={{ fontSize: 15, ...(item.destructive ? { color: t.colors.danger } : {}) }}>
                  {item.label}
                </Body>
                {item.hint ? <Body muted style={{ fontSize: 12.5, marginTop: 2 }}>{item.hint}</Body> : null}
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}
