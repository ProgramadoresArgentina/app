/**
 * Sticker tray personal: imágenes propias (elegidas de la galería) que se
 * guardan una vez y se reenvían con un tap, sin volver a subir el archivo.
 * No importa los stickers reales de WhatsApp (sandbox inaccesible), es un
 * tray propio de la app.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { compressSticker, getUploadUrl } from '@/lib/media';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { withPickerLoading } from '@/components/PickerLoading';

export interface Sticker {
  id: string;
  storage_key: string;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
}

export function useStickers() {
  const userId = useSession((s) => s.session?.user.id);
  return useQuery({
    queryKey: ['stickers', userId],
    enabled: !!userId,
    queryFn: async (): Promise<Sticker[]> => {
      const { data, error } = await supabase
        .from('stickers')
        .select('id, storage_key, mime, bytes, width, height, created_at')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as Sticker[];
    },
    staleTime: 60_000,
  });
}

/** Elige una imagen de la galería, la comprime a PNG y la guarda en el tray. */
export function useAddSticker() {
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);
  return useMutation({
    mutationFn: async (): Promise<Sticker | null> => {
      const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!granted) throw new Error('Necesitamos acceso a tu galería para agregar stickers.');
      const result = await withPickerLoading(() => ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
      }));
      const asset = result.assets?.[0];
      if (result.canceled || !asset) return null;

      const compressed = await compressSticker(asset.uri);
      const presigned = await getUploadUrl({
        scope: 'sticker',
        mime: compressed.mime,
        bytes: compressed.bytes,
        ext: compressed.ext,
      });
      const upload = await FileSystem.uploadAsync(presigned.upload_url, compressed.uri, {
        httpMethod: 'PUT',
        headers: { 'Content-Type': compressed.mime },
      });
      if (upload.status < 200 || upload.status >= 300) {
        throw new Error(`La subida falló (HTTP ${upload.status}).`);
      }
      const { data, error } = await supabase
        .from('stickers')
        .insert({
          user_id: userId,
          storage_key: presigned.storage_key,
          mime: compressed.mime,
          bytes: compressed.bytes,
          width: compressed.width,
          height: compressed.height,
        })
        .select('id, storage_key, mime, bytes, width, height, created_at')
        .single();
      if (error) throw new Error(error.message);
      return data as Sticker;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['stickers', userId] }),
  });
}

/**
 * Guarda un sticker recibido en el chat al tray propio: apunta al mismo
 * storage_key, nunca re-sube el archivo (aunque lo guarden miles de
 * personas, es una fila liviana por usuario, no una copia de la imagen).
 */
export function useSaveSticker() {
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);
  return useMutation({
    mutationFn: async (att: {
      storage_key: string;
      mime: string;
      bytes: number;
      width: number | null;
      height: number | null;
    }): Promise<void> => {
      const { error } = await supabase
        .from('stickers')
        .upsert(
          {
            user_id: userId,
            storage_key: att.storage_key,
            mime: att.mime,
            bytes: att.bytes,
            width: att.width,
            height: att.height,
          },
          { onConflict: 'user_id,storage_key', ignoreDuplicates: true }
        );
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['stickers', userId] }),
  });
}

export function useDeleteSticker() {
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('stickers').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['stickers', userId] }),
  });
}
