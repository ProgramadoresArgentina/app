/**
 * Resplandor radial sutil arriba de una pantalla, equivalente a CSS
 * `radial-gradient(ellipse 60% 50% at 50% 0%, <color> <opacity>, transparent 70%)`.
 * Va de fondo (absolute fill, sin toques). react-native-svg: anda en Expo Go.
 */
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

export function RadialGlow({ color, opacity, rx = '60%', ry = '50%' }: { color: string; opacity: number; rx?: string; ry?: string }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="0%" rx={rx} ry={ry} fx="50%" fy="0%" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="0.7" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#glow)" />
      </Svg>
    </View>
  );
}
