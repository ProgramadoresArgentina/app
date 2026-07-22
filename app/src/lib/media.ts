/**
 * Utilidades de media: compresión de imágenes, URLs firmadas de Supabase Storage
 * (vía Edge Functions) y subida con progreso/cancelación.
 */
import { useQuery } from '@tanstack/react-query';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { Image } from 'react-native';

import { invokeFunction } from '@/lib/supabase';
import { queryClient, queryKeys } from '@/lib/queryClient';

/** Límite de video configurable (default 100 MB). */
export const MAX_VIDEO_BYTES = Number(
  process.env.EXPO_PUBLIC_MAX_VIDEO_BYTES ?? String(100 * 1024 * 1024)
);

const MAX_IMAGE_SIDE = 1600;
const MAX_STICKER_SIDE = 512;
// La URL firmada expira a los 5 minutos: cacheamos 4 para no servir vencidas.
const MEDIA_URL_STALE_MS = 4 * 60_000;

export interface CompressedImage {
  uri: string;
  width: number;
  height: number;
  bytes: number;
  mime: 'image/jpeg';
  ext: 'jpg';
}

interface UploadUrlResponse {
  storage_key: string;
  upload_url: string;
  expires_in: number;
}

interface MediaUrlResponse {
  url: string;
  expires_in: number;
}

function getImageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      (err: unknown) => reject(err instanceof Error ? err : new Error('No se pudo leer la imagen'))
    );
  });
}

/** Redimensiona a máx 1600px de lado mayor y comprime a JPEG 0.75. */
export async function compressImage(uri: string): Promise<CompressedImage> {
  const { width, height } = await getImageSize(uri);
  const actions: ImageManipulator.Action[] = [];
  if (Math.max(width, height) > MAX_IMAGE_SIDE) {
    actions.push(
      width >= height ? { resize: { width: MAX_IMAGE_SIDE } } : { resize: { height: MAX_IMAGE_SIDE } }
    );
  }
  const result = await ImageManipulator.manipulateAsync(uri, actions, {
    compress: 0.75,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const info = await FileSystem.getInfoAsync(result.uri, { size: true });
  if (!info.exists) throw new Error('No se pudo procesar la imagen');
  return {
    uri: result.uri,
    width: result.width,
    height: result.height,
    bytes: (info as any).size ?? 0,
    mime: 'image/jpeg',
    ext: 'jpg',
  };
}

export interface CompressedSticker {
  uri: string;
  width: number;
  height: number;
  bytes: number;
  mime: 'image/png';
  ext: 'png';
}

/**
 * Redimensiona a máx 512px de lado mayor, en PNG (a diferencia de
 * compressImage no fuerza JPEG — preserva transparencia si la imagen
 * original la tiene, útil para stickers con fondo recortado).
 */
export async function compressSticker(uri: string): Promise<CompressedSticker> {
  const { width, height } = await getImageSize(uri);
  const actions: ImageManipulator.Action[] = [];
  if (Math.max(width, height) > MAX_STICKER_SIDE) {
    actions.push(
      width >= height ? { resize: { width: MAX_STICKER_SIDE } } : { resize: { height: MAX_STICKER_SIDE } }
    );
  }
  const result = await ImageManipulator.manipulateAsync(uri, actions, {
    format: ImageManipulator.SaveFormat.PNG,
  });
  const info = await FileSystem.getInfoAsync(result.uri, { size: true });
  if (!info.exists) throw new Error('No se pudo procesar el sticker');
  return {
    uri: result.uri,
    width: result.width,
    height: result.height,
    bytes: (info as any).size ?? 0,
    mime: 'image/png',
    ext: 'png',
  };
}

async function fetchMediaUrl(storageKey: string): Promise<string> {
  const res = await invokeFunction<MediaUrlResponse>('get-media-url', {
    storage_key: storageKey,
  });
  return res.url;
}

/**
 * URL firmada de descarga (imperativa), con cache compartido en TanStack.
 * CONTRATO: la importa el módulo de comunidad.
 */
export async function getMediaUrl(storageKey: string): Promise<string> {
  return queryClient.fetchQuery({
    queryKey: queryKeys.mediaUrl(storageKey),
    queryFn: () => fetchMediaUrl(storageKey),
    staleTime: MEDIA_URL_STALE_MS,
  });
}

/**
 * Hook de URL firmada para componentes (avatares, imágenes de chat).
 * CONTRATO: lo importa el módulo de comunidad.
 */
export function useMediaUrl(storageKey: string | null | undefined): {
  url: string | null;
  isLoading: boolean;
} {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.mediaUrl(storageKey ?? ''),
    queryFn: () => fetchMediaUrl(storageKey as string),
    enabled: !!storageKey,
    staleTime: MEDIA_URL_STALE_MS,
    gcTime: MEDIA_URL_STALE_MS,
  });
  return { url: data ?? null, isLoading: !!storageKey && isLoading };
}

/** Pide una presigned URL de subida para un attachment de mensaje. */
export async function getUploadUrl(params: {
  scope?: 'message' | 'avatar' | 'sticker' | 'post_cover';
  conversation_id?: string;
  message_id?: string;
  mime: string;
  bytes: number;
  ext: string;
}): Promise<UploadUrlResponse> {
  return invokeFunction<UploadUrlResponse>('get-upload-url', params);
}

export interface UploadHandle {
  promise: Promise<void>;
  cancel: () => void;
}

/** Sube un archivo con PUT, reportando progreso 0..1 y permitiendo cancelar. */
export function uploadWithProgress(
  uploadUrl: string,
  fileUri: string,
  mime: string,
  onProgress?: (fraction: number) => void
): UploadHandle {
  const task = FileSystem.createUploadTask(
    uploadUrl,
    fileUri,
    {
      httpMethod: 'PUT',
      headers: { 'Content-Type': mime },
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    },
    (progress) => {
      if (onProgress && progress.totalBytesExpectedToSend > 0) {
        onProgress(progress.totalBytesSent / progress.totalBytesExpectedToSend);
      }
    }
  );
  const promise = task.uploadAsync().then((res) => {
    if (!res) throw new Error('Subida cancelada');
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`La subida falló (HTTP ${res.status})`);
    }
  });
  return {
    promise,
    cancel: () => {
      void task.cancelAsync();
    },
  };
}

/** Valida el tamaño de un video antes de subir. */
export function assertVideoSize(bytes: number): void {
  if (bytes > MAX_VIDEO_BYTES) {
    const maxMb = Math.round(MAX_VIDEO_BYTES / 1024 / 1024);
    throw new Error(`El video supera el máximo de ${maxMb} MB. Elegí uno más corto o comprimilo.`);
  }
}
