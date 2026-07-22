// get-media-url: presigned URL de descarga (GET) con expiración corta.
// Valida que el solicitante sea miembro de la conversación dueña del archivo.
// La key tiene formato media/{conversation_id}/{message_id}/{uuid}.{ext}

import {
  corsHeaders,
  errorResponse,
  getUser,
  json,
  rateLimit,
  serviceClient,
} from "../_shared/utils.ts";
import { presignGet } from "../_shared/s3.ts";

const KEY_RE =
  /^media\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i;
// Avatares: visibles para cualquier usuario autenticado.
const AVATAR_KEY_RE = /^avatars\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i;
// Stickers: siempre visibles para el dueño (tray personal); para otros,
// solo si fueron efectivamente enviados como adjunto en una conversación
// de la que el solicitante es miembro.
const STICKER_KEY_RE = /^stickers\/([0-9a-f-]{36})\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i;
// Posts: portada + imágenes inline, visibles para cualquier autenticado
// (contenido editorial público). TTL largo porque la URL queda embebida
// tal cual dentro del body_html persistido (no se re-resuelve por lectura).
const POST_KEY_RE = /^posts\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i;
const POST_URL_TTL = 60 * 60 * 24 * 365; // 1 año

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse("Método no permitido", 405);

  const user = await getUser(req);
  if (!user) return errorResponse("No autenticado", 401);
  if (!rateLimit(`media:${user.id}`)) {
    return errorResponse("Demasiadas solicitudes, esperá un momento", 429);
  }

  let body: { storage_key?: string };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Body inválido");
  }

  const key = body.storage_key;
  if (!key) return errorResponse("storage_key inválida");

  if (AVATAR_KEY_RE.test(key)) {
    const url = await presignGet(key);
    return json({ url, expires_in: Number(Deno.env.get("DOWNLOAD_URL_TTL") ?? "300") });
  }

  if (POST_KEY_RE.test(key)) {
    const url = await presignGet(key, POST_URL_TTL);
    return json({ url, expires_in: POST_URL_TTL });
  }

  const stickerMatch = key.match(STICKER_KEY_RE);
  if (stickerMatch) {
    const db = serviceClient();
    if (stickerMatch[1] === user.id) {
      const url = await presignGet(key);
      return json({ url, expires_in: Number(Deno.env.get("DOWNLOAD_URL_TTL") ?? "300") });
    }
    // No es el dueño del prefijo: si lo guardó en su propio tray, acceso
    // directo (aunque después deje la conversación donde lo recibió).
    const { data: saved } = await db
      .from("stickers")
      .select("id")
      .eq("user_id", user.id)
      .eq("storage_key", key)
      .maybeSingle();
    if (saved) {
      const url = await presignGet(key);
      return json({ url, expires_in: Number(Deno.env.get("DOWNLOAD_URL_TTL") ?? "300") });
    }
    // Si no, solo si el sticker fue enviado en alguna conversación de la
    // que el solicitante es miembro. El mismo storage_key puede estar
    // referenciado por varios mensajes (no se re-sube en cada envío).
    const { data: atts } = await db
      .from("attachments")
      .select("message_id")
      .eq("storage_key", key)
      .limit(20);
    if (!atts || atts.length === 0) return errorResponse("Archivo inexistente", 404);
    const { data: msgs } = await db
      .from("messages")
      .select("conversation_id")
      .in("id", atts.map((a) => a.message_id));
    const conversationIds = [...new Set((msgs ?? []).map((m) => m.conversation_id))];
    let hasAccess = false;
    for (const convId of conversationIds) {
      const { data: isMember } = await db.rpc("is_member", { p_conversation: convId, p_user: user.id });
      if (isMember) { hasAccess = true; break; }
    }
    if (!hasAccess) return errorResponse("No tenés acceso a este archivo", 403);
    const url = await presignGet(key);
    return json({ url, expires_in: Number(Deno.env.get("DOWNLOAD_URL_TTL") ?? "300") });
  }

  const match = key.match(KEY_RE);
  if (!match) return errorResponse("storage_key inválida");
  const conversationId = match[1];

  const db = serviceClient();
  const { data: isMember, error } = await db.rpc("is_member", {
    p_conversation: conversationId,
    p_user: user.id,
  });
  if (error) return errorResponse("Error validando permisos", 500);
  if (!isMember) return errorResponse("No tenés acceso a este archivo", 403);

  // El attachment tiene que existir (evita probing de keys).
  const { data: att } = await db
    .from("attachments")
    .select("id")
    .eq("storage_key", key)
    .maybeSingle();
  if (!att) return errorResponse("Archivo inexistente", 404);

  const url = await presignGet(key);
  return json({ url, expires_in: Number(Deno.env.get("DOWNLOAD_URL_TTL") ?? "300") });
});
