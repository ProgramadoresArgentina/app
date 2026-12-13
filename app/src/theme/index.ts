/**
 * Identidad visual de IT Argentina.
 *
 * Dirección (2026-12): dark neutro y minimalista. Fondos grafito, cards
 * redondeadas (radio 24) apenas más claras que el fondo, texto blanco/gris y
 * acción principal en pill BLANCA con texto oscuro (sin color de marca
 * saturado). Tabs/segmentos como pills, bottom nav flotante en pill.
 *
 * Tipografía: Inter en todo (display = Inter bold).
 * La app es siempre dark.
 */
export const palette = {
  celeste: '#75AADB', // primario — celeste argentino
  celesteDark: '#4A86BE',
  sol: '#F6B40E', // acento — dorado sol de la bandera
  carbon: '#121212', // fondo dark (grafito neutro)
  superficie: '#1E1E1E', // cards
  superficieAlta: '#2A2A2A', // cards elevadas, chips, botones secundarios
  niebla: '#F5F5F5', // texto principal
  papel: '#FFFFFF',
  tinta: '#16202B', // texto sobre light
  verde: '#3FB68B', // éxito / checks de leído
  verdeAccion: '#4D6F1B', // CTA principal — botones, segmented control activo
  rojo: '#E05A4E', // errores / destructivo
  grisTexto: '#8E8E8E', // texto secundario
  celesteTick: '#53BDEB', // doble check de leído (estilo WhatsApp) — sin uso, ver softUI.accent
  lima: '#B7FF00', // acento tech cyberpunk (== softUI.accent), para slots del theme "clásico"
  azulMencion: '#00F0FF', // badge de mención @ — cian tech (== glitchCyan), no celeste WhatsApp
  verdeBadge: '#B7FF00', // badge de no leídos — lima tech, no verde WhatsApp
  pizarra: '#3B4A5A', // acción neutral (swipe silenciar)
  pozo: '#0A0A0A', // superficie más hundida que el fondo (tracks, wells)
  blanco: '#FFFFFF', // acción principal (pill blanca) y acentos
  borde: '#2A2A2A', // bordes/divisores
  glitchRed: '#FF2E63', // canal rojo del flash "RGB split" (chat DM, mensaje nuevo)
  glitchCyan: '#00F0FF', // canal cian del flash "RGB split" (chat DM, mensaje nuevo)
  feedAzul: '#4C8DF6', // ícono de posts con foto en el feed del Muro; badge de no vistos (Siguiendo)
  naranja: '#F28C38', // badge de no vistos (Todos), notificaciones de posts
  toastProgreso: '#F2C230', // trazo de tiempo restante del toast
  eventoBloque: '#66B48A', // bloques de evento en el calendario (texto oscuro encima)
  // Colores de los avatares por defecto (assets/avatars): degradés pastel.
  avatarCeleste: '#76D3ED',
  avatarVioleta: '#A29DFF',
  avatarNaranja: '#F69B28',
  avatarAmarillo: '#F6D049',
  chatsGlow: '#38BDF8', // resplandor celeste arriba de Chats (al 9%)
  lila: '#F1C7F6', // burbuja del último mensaje en la card destacada de Todos los chats (texto oscuro)
  nocheLogin: '#181818', // color en el que termina la ilustración del login (assets/login-bg.jpg)
} as const;

export type Theme = {
  dark: boolean;
  colors: {
    background: string;
    surface: string;
    surfaceHigh: string;
    primary: string;
    accent: string;
    text: string;
    textMuted: string;
    bubbleMine: string;
    bubbleOther: string;
    success: string;
    danger: string;
    border: string;
    action: string;
    tickRead: string;
    mention: string;
    unreadBadge: string;
    neutral: string;
    surfaceLow: string;
  };
};

export const darkTheme: Theme = {
  dark: true,
  colors: {
    background: palette.carbon,
    surface: palette.superficie,
    surfaceHigh: palette.superficieAlta,
    primary: palette.blanco,
    accent: palette.blanco,
    text: palette.niebla,
    textMuted: palette.grisTexto,
    bubbleMine: '#323234', // burbuja propia: gris un paso más claro que la ajena
    bubbleOther: palette.superficie,
    success: palette.verde,
    danger: palette.rojo,
    border: palette.borde,
    action: palette.blanco,
    tickRead: palette.celesteTick,
    mention: palette.blanco,
    unreadBadge: palette.blanco,
    neutral: palette.pizarra,
    surfaceLow: palette.pozo,
  },
};

export const lightTheme: Theme = {
  dark: false,
  colors: {
    background: '#F4F7FA',
    surface: palette.papel,
    surfaceHigh: '#EAF1F7',
    primary: palette.celesteDark,
    accent: '#D89C04',
    text: palette.tinta,
    textMuted: '#5C6B7A',
    bubbleMine: '#075E54',  // WhatsApp dark green
    bubbleOther: '#2C2C2C', // dark for contrast
    success: '#2E8F6E',
    danger: '#C44539',
    border: '#DDE5EC',
    action: palette.verdeAccion,
    tickRead: palette.celesteTick,
    mention: palette.azulMencion,
    unreadBadge: palette.verdeBadge,
    neutral: palette.pizarra,
    surfaceLow: palette.pozo,
  },
};

export const fonts = {
  display: 'Inter_700Bold',
  displayMedium: 'Inter_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodyBold: 'Inter_700Bold',
  // Antes Silkscreen (estética pixel/cyberpunk, descartada 2026-12). Queda como
  // alias para etiquetas chicas; no usar en código nuevo.
  pixel: 'Inter_500Medium',
} as const;

export const spacing = (n: number) => n * 4;

/**
 * "Dark soft UI" — tokens del sistema neutro: cards agrupadas de bajo
 * contraste y acento BLANCO (pill blanca + texto bgMain encima).
 */
/** Degradé de los avatares (celeste → violeta): tab seleccionado de Posts, FAB de eventos, botón Editar. */
export const avatarGradient = [palette.avatarCeleste, palette.avatarVioleta] as const;

export const softUI = {
  bgMain: '#121212',
  bgCard: '#1E1E1E',
  bgCardHover: '#2A2A2A',
  borderSoft: 'rgba(255,255,255,0.06)',
  dividerSoft: 'rgba(255,255,255,0.05)',
  textPrimary: '#F5F5F5',
  textSecondary: '#8E8E8E',
  iconMuted: '#A3A3A3',
  accent: '#FFFFFF',
  danger: '#E05A4E',
  // Heatmap de racha de chat (perfil): paleta idéntica a la de contribuciones
  // de GitHub (dark mode), de menos a más actividad.
  heatmapLevels: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'] as string[],
  radiusCard: 24,
  radiusPill: 999,
  screenPadding: 20,
  rowHeight: 46,
} as const;

/**
 * Colores de marcas de terceros que sus guías exigen tal cual (no tematizables).
 */
export const brandColors = {
  // Logo "G" oficial para botones "Continuar con Google".
  googleBlue: '#4285F4',
  googleRed: '#EA4335',
  googleYellow: '#FBBC05',
  googleGreen: '#34A853',
} as const;

// La app es SIEMPRE dark: no sigue el tema del sistema (decisión de producto).
export function useTheme(): Theme {
  return darkTheme;
}

/**
 * Acento por sección. Con el sistema neutro todas usan el mismo (blanco);
 * se mantiene el mapa para no tocar cada pantalla.
 */
export const tabAccentColors = {
  chats: softUI.accent,
  events: softUI.accent,
  posts: softUI.accent,
  jobs: softUI.accent,
} as const;
