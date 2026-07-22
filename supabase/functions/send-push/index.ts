// send-push: fan-out de notificaciones push al insertarse un mensaje.
// Se invoca desde un Database Webhook (INSERT en public.messages).
//
// Reglas "inteligentes":
//   - mention_all: todos los miembros no silenciados (excepto nivel 'none')
//   - reply_to_id: el autor del mensaje respondido siempre recibe notif (salvo 'none' o mute)
//   - notif_level 'mentions': solo si está en mentions[], mention_all, o es el autor respondido
//   - notif_level 'all':      siempre (si no está silenciado)
//   - notif_level 'none':     nunca
//   - muted_until en el futuro: nunca
//   - bloqueó al emisor: nunca
//   - push_preview=false: título y body genéricos (privacidad)

import { errorResponse, json, serviceClient } from "../_shared/utils.ts";
import { presignGet } from "../_shared/s3.ts";

type MessageRecord = {
  id: string;
  conversation_id: string;
  sender_id: string;
  type: string;
  body: string | null;
  mentions: string[];
  mention_all: boolean;
  reply_to_id: string | null;
  deleted_at: string | null;
};

const TYPE_LABEL: Record<string, string> = {
  image: "📷 Foto",
  video: "🎬 Video",
  audio: "🎙️ Nota de voz",
  file: "📎 Archivo",
  sticker: "🎨 Sticker",
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return errorResponse("Método no permitido", 405);

  const auth = req.headers.get("Authorization") ?? "";
  const secret = Deno.env.get("PUSH_WEBHOOK_SECRET") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (auth !== `Bearer ${secret}`) {
    return errorResponse("No autorizado", 401);
  }

  let payload: { type: string; record: MessageRecord };
  try {
    payload = await req.json();
  } catch {
    return errorResponse("Body inválido");
  }
  if (payload.type !== "INSERT" || !payload.record) return json({ skipped: true });

  const msg = payload.record;
  if (msg.deleted_at || msg.type === "system") return json({ skipped: true });

  const db = serviceClient();

  // Fetch en paralelo: sender, conversación, miembros + autor del mensaje respondido
  const [{ data: sender }, { data: conversation }, { data: members }, replyAuthorResult] =
    await Promise.all([
      db.from("profiles").select("display_name, username, avatar_key").eq("id", msg.sender_id).single(),
      db.from("conversations").select("type, title, avatar_key").eq("id", msg.conversation_id).single(),
      db
        .from("conversation_members")
        .select("user_id, muted_until, notif_level")
        .eq("conversation_id", msg.conversation_id)
        .neq("user_id", msg.sender_id),
      // Quién escribió el mensaje que se está respondiendo
      msg.reply_to_id
        ? db.from("messages").select("sender_id").eq("id", msg.reply_to_id).single()
        : Promise.resolve({ data: null }),
    ]);

  if (!sender || !conversation || !members?.length) return json({ sent: 0 });

  const now = Date.now();
  const replyAuthorId: string | null = (replyAuthorResult.data as { sender_id: string } | null)?.sender_id ?? null;

  const candidates = members.filter((m) => {
    // Nunca notificar con nivel 'none'
    if (m.notif_level === "none") return false;
    // Nunca notificar si está silenciado
    if (m.muted_until && new Date(m.muted_until).getTime() > now) return false;

    // Con nivel 'all': siempre
    if (m.notif_level === "all") return true;

    // Con nivel 'mentions': notificar si…
    // …es mencionado directamente
    if (msg.mentions?.includes(m.user_id)) return true;
    // …el admin envió @todos
    if (msg.mention_all) return true;
    // …es el autor del mensaje que se está respondiendo
    if (replyAuthorId && m.user_id === replyAuthorId) return true;
    // …es DM (siempre notificar en DMs aunque sea nivel mentions)
    if (conversation.type === "dm") return true;

    return false;
  });

  if (!candidates.length) return json({ sent: 0 });

  const userIds = candidates.map((m) => m.user_id);

  const [{ data: blocks }, { data: tokens }, { data: profiles }] =
    await Promise.all([
      db
        .from("blocked_users")
        .select("blocker_id")
        .eq("blocked_id", msg.sender_id)
        .in("blocker_id", userIds),
      db.from("push_tokens").select("user_id, token").in("user_id", userIds),
      db.from("profiles").select("id, push_preview").in("id", userIds),
    ]);

  const blockedBy = new Set((blocks ?? []).map((b) => b.blocker_id));
  const previewOf = new Map((profiles ?? []).map((p) => [p.id, p.push_preview]));

  const senderName = sender.display_name;
  const isDm = conversation.type === "dm";
  // DM: título = quién lo mandó, body = el mensaje solo.
  // Grupo: título = nombre del grupo, body = "quién lo mandó: mensaje".
  const title = isDm ? senderName : conversation.title;

  let previewBody = msg.body?.slice(0, 140) || TYPE_LABEL[msg.type] || "Nuevo mensaje";
  if (msg.mention_all) previewBody = `📢 ${previewBody}`;
  const bodyText = isDm ? previewBody : `${senderName}: ${previewBody}`;

  // Foto para la notificación: la del otro en un DM, la del grupo si es grupal.
  const imageKey = isDm ? sender.avatar_key : conversation.avatar_key;
  let imageUrl: string | null = null;
  if (imageKey) {
    try {
      imageUrl = await presignGet(imageKey, 3600);
    } catch {
      imageUrl = null;
    }
  }

  const notifications = (tokens ?? [])
    .filter((t) => !blockedBy.has(t.user_id))
    .map((t) => {
      const hidePreview = previewOf.get(t.user_id) === false;
      // Si es una respuesta al receptor, personalizar el título
      const isReplyTarget = replyAuthorId === t.user_id;
      const notifTitle = hidePreview
        ? "Programadores Argentina"
        : isReplyTarget
        ? `${senderName} respondió tu mensaje`
        : title;
      return {
        to: t.token,
        sound: "default" as const,
        title: notifTitle,
        body: hidePreview ? "Nuevo mensaje" : bodyText,
        ...(imageUrl && !hidePreview ? { richContent: { image: imageUrl } } : {}),
        data: {
          url: `paapp://chat/${msg.conversation_id}`,
          conversation_id: msg.conversation_id,
          message_id: msg.id,
        },
        channelId: "messages",
      };
    });

  if (!notifications.length) return json({ sent: 0 });

  let sent = 0;
  const accessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
  for (let i = 0; i < notifications.length; i += 100) {
    const chunk = notifications.slice(i, i + 100);
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(chunk),
    });
    if (res.ok) {
      const result = await res.json();
      const tickets: Array<{ status: string; details?: { error?: string } }> =
        result.data ?? [];
      for (let j = 0; j < tickets.length; j++) {
        if (tickets[j].status === "ok") sent++;
        else if (tickets[j].details?.error === "DeviceNotRegistered") {
          await db.from("push_tokens").delete().eq("token", chunk[j]!.to);
        }
      }
    }
  }

  return json({ sent });
});
