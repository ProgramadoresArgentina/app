import { S3Client, PutObjectCommand, GetObjectCommand } from "npm:@aws-sdk/client-s3@3";
import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner@3";

/**
 * Cliente S3 apuntando a MinIO. `forcePathStyle: true` es obligatorio:
 * MinIO no soporta virtual-hosted-style buckets.
 * Estas credenciales viven SOLO en el entorno de las Edge Functions.
 */
export function s3Client(): S3Client {
  return new S3Client({
    endpoint: Deno.env.get("S3_ENDPOINT")!,
    region: Deno.env.get("S3_REGION") ?? "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: Deno.env.get("S3_ACCESS_KEY")!,
      secretAccessKey: Deno.env.get("S3_SECRET_KEY")!,
    },
  });
}

export const BUCKET = () => Deno.env.get("S3_BUCKET") ?? "media";

export async function presignPut(
  key: string,
  mime: string,
  bytes: number,
): Promise<string> {
  const ttl = Number(Deno.env.get("UPLOAD_URL_TTL") ?? "600");
  const cmd = new PutObjectCommand({
    Bucket: BUCKET(),
    Key: key,
    ContentType: mime,
    ContentLength: bytes,
  });
  return await getSignedUrl(s3Client(), cmd, { expiresIn: ttl });
}

export async function presignGet(key: string): Promise<string> {
  const ttl = Number(Deno.env.get("DOWNLOAD_URL_TTL") ?? "300");
  const cmd = new GetObjectCommand({ Bucket: BUCKET(), Key: key });
  return await getSignedUrl(s3Client(), cmd, { expiresIn: ttl });
}
