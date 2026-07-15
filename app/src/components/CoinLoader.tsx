/**
 * Loader oficial de la app: la moneda girando (WebP animado del asset
 * original en video). Siempre cacheado — el asset viene embebido en el
 * bundle y además se precarga al arrancar con preloadCoin(), así nunca
 * aparece en blanco ni se re-descarga.
 */
import React from 'react';
import { Image } from 'expo-image';
import { Asset } from 'expo-asset';

const coinAnimation = require('../../assets/coin.webp');

/** Llamar una vez al arrancar la app (RootLayout) para calentar el cache. */
export function preloadCoin(): void {
  void Asset.fromModule(coinAnimation).downloadAsync().catch(() => {
    // Si falla la precarga no es fatal: el asset embebido se carga on-demand.
  });
}

export function CoinLoader({ size = 96 }: { size?: number }) {
  return (
    <Image
      source={coinAnimation}
      style={{ width: size, height: size }}
      contentFit="contain"
      autoplay
      cachePolicy="memory-disk"
    />
  );
}
