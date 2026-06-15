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
