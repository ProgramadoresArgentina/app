/**
 * Identidad visual de Programadores Argentina.
 *
 * Paleta "Río de la Plata de noche": carbón azulado de fondo, celeste
 * argentino como primario y dorado sol como acento. Documentada en README.
 *
 * Tipografías: Space Grotesk (display, técnica y con carácter) +
 * Inter (body, legibilidad en chat).
 */
import { useColorScheme } from 'react-native';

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
  },
};

export const fonts = {
  display: 'SpaceGrotesk_700Bold',
  displayMedium: 'SpaceGrotesk_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodyBold: 'Inter_700Bold',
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
  radiusCard: 16,
  radiusPill: 999,
  screenPadding: 20,
  rowHeight: 46,
} as const;

export function useTheme(): Theme {
  const scheme = useColorScheme();
  return scheme === 'light' ? lightTheme : darkTheme;
}
