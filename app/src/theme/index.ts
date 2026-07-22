/**
 * Identidad visual de Programadores Argentina.
 *
 * Paleta "Río de la Plata de noche": carbón azulado de fondo, celeste
 * argentino como primario y dorado sol como acento. Documentada en README.
 *
 * Tipografías: Space Grotesk (display, técnica y con carácter) +
 * Inter (body, legibilidad en chat).
 */
export const palette = {
  celeste: '#75AADB', // primario — celeste argentino
  celesteDark: '#4A86BE',
  sol: '#F6B40E', // acento — dorado sol de la bandera
  carbon: '#0E1116', // fondo dark
  superficie: '#1A222E', // cards/burbujas dark
  superficieAlta: '#243040',
  niebla: '#E8EEF4', // texto sobre dark / fondo light
  papel: '#FFFFFF',
  tinta: '#16202B', // texto sobre light
  verde: '#3FB68B', // éxito / checks de leído
  verdeAccion: '#4D6F1B', // CTA principal — botones, segmented control activo
  rojo: '#E05A4E', // errores / destructivo
  grisTexto: '#8A99A8',
  celesteTick: '#53BDEB', // doble check de leído (estilo WhatsApp) — sin uso, ver softUI.accent
  lima: '#B7FF00', // acento tech cyberpunk (== softUI.accent), para slots del theme "clásico"
  azulMencion: '#00F0FF', // badge de mención @ — cian tech (== glitchCyan), no celeste WhatsApp
  verdeBadge: '#B7FF00', // badge de no leídos — lima tech, no verde WhatsApp
  pizarra: '#3B4A5A', // acción neutral (swipe silenciar)
  pozo: '#12101A', // superficie más hundida que el fondo (tracks, wells)
  glitchRed: '#FF2E63', // canal rojo del flash "RGB split" (chat DM, mensaje nuevo)
  glitchCyan: '#00F0FF', // canal cian del flash "RGB split" (chat DM, mensaje nuevo)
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
    primary: palette.celeste,
    accent: palette.sol,
    text: palette.niebla,
    textMuted: palette.grisTexto,
    bubbleMine: '#075E54',  // WhatsApp dark green
    bubbleOther: '#1E2028', // dark charcoal
    success: palette.verde,
    danger: palette.rojo,
    border: '#2B3645',
    action: palette.verdeAccion,
    tickRead: palette.celesteTick,
    mention: palette.azulMencion,
    unreadBadge: palette.verdeBadge,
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
  display: 'SpaceGrotesk_700Bold',
  displayMedium: 'SpaceGrotesk_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodyBold: 'Inter_700Bold',
  pixel: 'Silkscreen_400Regular', // acentos "tech" (marquee del título de página)
} as const;

export const spacing = (n: number) => n * 4;

/**
 * "Dark soft UI" — paleta fija (no sigue light/dark del sistema) para
 * pantallas de Perfil y Configuración. Cards agrupadas, bajo contraste,
 * acento lima puntual.
 */
export const softUI = {
  bgMain: '#0B0B0D',
  bgCard: '#1D1D22',
  bgCardHover: '#232329',
  borderSoft: 'rgba(255,255,255,0.04)',
  dividerSoft: 'rgba(255,255,255,0.035)',
  textPrimary: '#F2F2F4',
  textSecondary: '#8F8F98',
  iconMuted: '#9A9AA3',
  accent: '#B7FF00',
  danger: '#E05A4E',
  // Heatmap de racha de chat (perfil): paleta idéntica a la de contribuciones
  // de GitHub (dark mode), de menos a más actividad.
  heatmapLevels: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'] as string[],
  radiusCard: 16,
  radiusPill: 999,
  screenPadding: 20,
  rowHeight: 46,
} as const;

// La app es SIEMPRE dark: no sigue el tema del sistema (decisión de producto).
export function useTheme(): Theme {
  return darkTheme;
}

/**
 * Color de acento por sección (wayfinding): mismo color en la franja del
 * PageHeader y en el tint activo de su tab en la bottom nav.
 */
export const tabAccentColors = {
  chats: softUI.accent, // lima/verde
  events: palette.celeste, // celeste/azul
  posts: palette.sol, // dorado
  conocer: palette.glitchRed, // rosa/rojo
  jobs: palette.glitchCyan, // cian
} as const;
