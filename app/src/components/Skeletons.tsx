/**
 * Skeletons de página: mientras carga una pantalla se muestra la forma de lo
 * que va a aparecer (no spinners ni loaders animados a pantalla completa).
 * Regla de la app: toda carga de página o lista usa estos (o `Skeleton`
 * suelto con la forma del contenido). Los spinners quedan solo para acciones
 * en curso dentro de un botón (guardar, enviar, unirse) y para "cargar más"
 * al pie de una lista.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Skeleton } from '@/components/Effects';
import { softUI, spacing } from '@/theme';

/** Renglones de texto: el último más corto. */
export function SkeletonLines({ lines = 3, height = 12, style }: { lines?: number; height?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: spacing(2) }, style]}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          style={{ height, borderRadius: height / 2, width: i === lines - 1 && lines > 1 ? '60%' : '100%' }}
        />
      ))}
    </View>
  );
}

/** Fila de lista: avatar redondo + dos renglones (chats, usuarios, comentarios). */
export function SkeletonRow({ avatar = 48 }: { avatar?: number }) {
  return (
    <View style={styles.row}>
      <Skeleton style={{ width: avatar, height: avatar, borderRadius: avatar / 2 }} />
      <View style={{ flex: 1, gap: spacing(2) }}>
        <Skeleton style={{ height: 14, width: '45%', borderRadius: 7 }} />
        <Skeleton style={{ height: 12, width: '80%', borderRadius: 6 }} />
      </View>
    </View>
  );
}

export function ListSkeleton({ rows = 6, avatar = 48 }: { rows?: number; avatar?: number }) {
  return (
    <View accessibilityLabel="Cargando" style={{ paddingVertical: spacing(2) }}>
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonRow key={i} avatar={avatar} />
      ))}
    </View>
  );
}

/** Card de publicación del Muro: autor, texto y (a veces) imagen. */
export function PostCardSkeleton({ image = false }: { image?: boolean }) {
  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', gap: spacing(3), alignItems: 'center' }}>
        <Skeleton style={{ width: 40, height: 40, borderRadius: 20 }} />
        <View style={{ flex: 1, gap: spacing(1.5) }}>
          <Skeleton style={{ height: 13, width: '40%', borderRadius: 7 }} />
          <Skeleton style={{ height: 11, width: '25%', borderRadius: 6 }} />
        </View>
      </View>
      <SkeletonLines lines={2} style={{ marginTop: spacing(3) }} />
      {image ? <Skeleton style={{ height: 180, borderRadius: 16, marginTop: spacing(3) }} /> : null}
    </View>
  );
}

/** Perfil: portada, avatar, nombre, datos, tabs y un par de publicaciones. */
export function ProfileSkeleton() {
  return (
    <View accessibilityLabel="Cargando perfil">
      <Skeleton style={{ height: 170, borderRadius: 0 }} />
      <View style={{ paddingHorizontal: spacing(5) }}>
        <View style={styles.profileAvatarWrap}>
          <Skeleton style={{ width: 92, height: 92, borderRadius: 46 }} />
        </View>
        <Skeleton style={{ height: 22, width: '55%', borderRadius: 11, marginTop: spacing(3) }} />
        <Skeleton style={{ height: 13, width: '70%', borderRadius: 7, marginTop: spacing(2.5) }} />
        <View style={{ flexDirection: 'row', gap: spacing(4), marginTop: spacing(4) }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={{ height: 13, width: 72, borderRadius: 7 }} />
          ))}
        </View>
        <SkeletonLines lines={2} style={{ marginTop: spacing(4) }} />
        <View style={{ flexDirection: 'row', gap: spacing(3), marginTop: spacing(6) }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} style={{ height: 14, flex: 1, borderRadius: 7 }} />
          ))}
        </View>
      </View>
      <View style={{ marginTop: spacing(4), gap: spacing(2) }}>
        <PostCardSkeleton image />
        <PostCardSkeleton />
      </View>
    </View>
  );
}

/** Detalle de publicación: el post y algunos comentarios. */
export function PostDetailSkeleton() {
  return (
    <View accessibilityLabel="Cargando publicación">
      <PostCardSkeleton image />
      <View style={{ paddingHorizontal: spacing(4), marginTop: spacing(4) }}>
        <Skeleton style={{ height: 16, width: 120, borderRadius: 8 }} />
      </View>
      <ListSkeleton rows={3} avatar={36} />
    </View>
  );
}

/** Artículo / detalle largo: título, imagen y párrafos. */
export function ArticleSkeleton() {
  return (
    <View accessibilityLabel="Cargando" style={{ padding: spacing(5), gap: spacing(4) }}>
      <SkeletonLines lines={2} height={24} />
      <Skeleton style={{ height: 13, width: '40%', borderRadius: 7 }} />
      <Skeleton style={{ height: 200, borderRadius: 20 }} />
      <SkeletonLines lines={4} />
      <SkeletonLines lines={3} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
  },
  card: {
    marginHorizontal: spacing(4),
    padding: spacing(4),
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
  },
  profileAvatarWrap: {
    marginTop: -46,
  },
});
