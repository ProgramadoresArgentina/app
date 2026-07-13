import { compressImage, getUploadUrl, uploadWithProgress } from '@/lib/media';

/** Comprime y sube un avatar (perfil o grupo); devuelve la storage_key. */
export async function uploadAvatar(localUri: string): Promise<string> {
  const img = await compressImage(localUri);
  const { storage_key, upload_url } = await getUploadUrl({
    scope: 'avatar',
    mime: img.mime,
    bytes: img.bytes,
    ext: img.ext,
  });
  await uploadWithProgress(upload_url, img.uri, img.mime, () => {}).promise;
  return storage_key;
}
