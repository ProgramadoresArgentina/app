/**
 * Apertura "desde lo que tocaste" (eventos, chats, publicaciones, perfiles):
 * la card/fila tocada se mide (posición en pantalla + color) y la pantalla
 * nueva crece desde ahí (ver components/ExpandFromOrigin). El origen se
 * guarda acá un instante, entre el toque y el montaje.
 */
import type { ViewInstance } from 'react-native';

export interface ExpandOrigin {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  radius: number;
}

let pending: ExpandOrigin | null = null;

/** Lo consume el detalle al montarse (una sola vez). */
export function takeExpandOrigin(): ExpandOrigin | null {
  const o = pending;
  pending = null;
  return o;
}

/** Mide la card y navega. Si no se puede medir, navega igual (apertura por defecto). */
export function openFrom(node: ViewInstance | null, color: string, go: () => void, radius = 18): void {
  if (!node) {
    go();
    return;
  }
  node.measureInWindow((x, y, width, height) => {
    pending = width > 0 && height > 0 ? { x, y, width, height, color, radius } : null;
    go();
  });
}

/** Alias histórico (eventos). */
export const openEventFrom = openFrom;
