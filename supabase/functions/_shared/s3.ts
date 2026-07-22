import { serviceClient } from "./utils.ts";

export const BUCKET = "media";

export async function presignPut(key: string, _mime: string, _bytes: number): Promise<string> {
  const { data, error } = await serviceClient().storage
    .from(BUCKET)
    .createSignedUploadUrl(key);
  if (error || !data) throw error ?? new Error("storage upload url failed");
  return data.signedUrl;
}

export async function presignGet(key: string, ttlSeconds?: number): Promise<string> {
  const ttl = ttlSeconds ?? Number(Deno.env.get("DOWNLOAD_URL_TTL") ?? "300");
  const { data, error } = await serviceClient().storage
    .from(BUCKET)
    .createSignedUrl(key, ttl);
  if (error || !data) throw error ?? new Error("storage download url failed");
  return data.signedUrl;
}
