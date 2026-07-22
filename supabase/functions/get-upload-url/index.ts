// get-upload-url: emite una presigned URL de PUT hacia Supabase Storage.
// Valida: usuario autenticado + miembro con permiso de publicar en la
// conversación + MIME permitido + tamaño máximo por tipo.
// Estructura del bucket: media/{conversation_id}/{message_id}/{uuid}.{ext}

import {
  corsHeaders,
  errorResponse,
  getUser,
  json,
  rateLimit,
  serviceClient,
} from "../_shared/utils.ts";
import { presignPut } from "../_shared/s3.ts";

const MIME_RULES: Record<string, { exts: string[]; maxEnv: string }> = {
  "image/jpeg": { exts: ["jpg", "jpeg"], maxEnv: "MAX_IMAGE_BYTES" },
  "image/png": { exts: ["png"], maxEnv: "MAX_IMAGE_BYTES" },
  "image/webp": { exts: ["webp"], maxEnv: "MAX_IMAGE_BYTES" },
  "image/gif": { exts: ["gif"], maxEnv: "MAX_IMAGE_BYTES" },
  "video/mp4": { exts: ["mp4"], maxEnv: "MAX_VIDEO_BYTES" },
  "video/quicktime": { exts: ["mov"], maxEnv: "MAX_VIDEO_BYTES" },
  "audio/m4a": { exts: ["m4a"], maxEnv: "MAX_AUDIO_BYTES" },
  "audio/mp4": { exts: ["m4a"], maxEnv: "MAX_AUDIO_BYTES" },
  "audio/mpeg": { exts: ["mp3"], maxEnv: "MAX_AUDIO_BYTES" },
  "application/pdf": { exts: ["pdf"], maxEnv: "MAX_FILE_BYTES" },
  "application/zip": { exts: ["zip"], maxEnv: "MAX_FILE_BYTES" },
  "text/plain": { exts: ["txt"], maxEnv: "MAX_FILE_BYTES" },
  "application/msword": { exts: ["doc"], maxEnv: "MAX_FILE_BYTES" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    exts: ["docx"],
    maxEnv: "MAX_FILE_BYTES",
  },
};

const DEFAULT_MAX: Record<string, number> = {
  MAX_IMAGE_BYTES: 10 * 1024 * 1024,
  MAX_VIDEO_BYTES: 100 * 1024 * 1024,
  MAX_AUDIO_BYTES: 25 * 1024 * 1024,
  MAX_FILE_BYTES: 50 * 1024 * 1024,
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse("Método no permitido", 405);

  const user = await getUser(req);
  if (!user) return errorResponse("No autenticado", 401);
  if (!rateLimit(`upload:${user.id}`)) {
    return errorResponse("Demasiadas solicitudes, esperá un momento", 429);
  }

  let body: {
    scope?: "message" | "avatar" | "sticker" | "post_cover";
    conversation_id?: string;
    message_id?: string;
    mime?: string;
    bytes?: number;
    ext?: string;
  };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Body inválido");
  }

  const scope = body.scope ?? "message";
  const { conversation_id, message_id, mime, bytes, ext } = body;

  if (scope === "message") {
    if (!conversation_id || !UUID_RE.test(conversation_id)) {
      return errorResponse("conversation_id inválido");
    }
    if (!message_id || !UUID_RE.test(message_id)) {
      return errorResponse("message_id inválido");
    }
  } else if (mime && !mime.startsWith("image/")) {
    return errorResponse("Los avatares, stickers y portadas solo aceptan imágenes", 415);
  }

  if (scope === "post_cover") {
    const db = serviceClient();
    const { data: profile, error } = await db
      .from("profiles")
      .select("is_global_admin")
      .eq("id", user.id)
      .single();
    if (error || !profile?.is_global_admin) {
      return errorResponse("Solo los administradores pueden subir portadas de posts", 403);
    }
  }

  if (!mime || !(mime in MIME_RULES)) {
    return errorResponse(`Tipo de archivo no permitido: ${mime}`, 415);
  }
  const rule = MIME_RULES[mime];
  if (!ext || !rule.exts.includes(ext.toLowerCase())) {
    return errorResponse("Extensión no coincide con el tipo de archivo");
  }
  const maxBytes = Number(
    Deno.env.get(rule.maxEnv) ?? DEFAULT_MAX[rule.maxEnv],
  );
  if (!bytes || bytes <= 0 || bytes > maxBytes) {
    return errorResponse(
      `Tamaño inválido: máximo ${(maxBytes / 1024 / 1024).toFixed(0)} MB`,
      413,
    );
  }

  let key: string;
  if (scope === "avatar") {
    // Avatares de perfil/grupo: carpeta propia del usuario.
    key = `avatars/${user.id}/${crypto.randomUUID()}.${ext.toLowerCase()}`;
  } else if (scope === "sticker") {
    // Sticker tray personal: carpeta propia del usuario, reutilizable en varios envíos.
    key = `stickers/${user.id}/${crypto.randomUUID()}.${ext.toLowerCase()}`;
  } else if (scope === "post_cover") {
    // Portada/imágenes inline de posts: ya validamos is_global_admin arriba.
    key = `posts/${user.id}/${crypto.randomUUID()}.${ext.toLowerCase()}`;
  } else {
    // Membresía + permiso de publicación (mismas reglas que RLS de messages).
    const db = serviceClient();
    const { data: canPost, error } = await db.rpc("can_post", {
      p_conversation: conversation_id,
      p_user: user.id,
    });
    if (error) return errorResponse("Error validando permisos", 500);
    if (!canPost) return errorResponse("No podés subir archivos a esta conversación", 403);
    key = `media/${conversation_id}/${message_id}/${crypto.randomUUID()}.${ext.toLowerCase()}`;
  }
  const url = await presignPut(key, mime, bytes);

  return json({ storage_key: key, upload_url: url, expires_in: Number(Deno.env.get("UPLOAD_URL_TTL") ?? "600") });
});
