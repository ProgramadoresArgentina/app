// notify-post: dispara la notificación (in-app + push) de un post ya
// publicado. Se llama con la sesión del propio admin (JWT), a diferencia
// de post-job que usa una API key externa.
//
//   POST { post_id: string }
//
// Requiere que quien llama sea admin global y que el post esté publicado.
// Idempotente en el sentido de "se puede reenviar": actualiza notified_at
// cada vez, el cliente decide si confirma el reenvío.

import { errorResponse, getUser, json, serviceClient } from "../_shared/utils.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

type PushMessage = {
  to: string;
  sound: "default";
  title: string;
  body: string;
  data: Record<string, string>;
  channelId: string;
};

async function sendExpoPush(db: SupabaseClient, notifications: PushMessage[]): Promise<number> {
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
    if (!res.ok) continue;
    const result = await res.json();
    const tickets: Array<{ status: string; details?: { error?: string } }> = result.data ?? [];
    for (let j = 0; j < tickets.length; j++) {
      if (tickets[j].status === "ok") sent++;
      else if (tickets[j].details?.error === "DeviceNotRegistered") {
        await db.from("push_tokens").delete().eq("token", chunk[j]!.to);
      }
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return errorResponse("Método no permitido", 405);

  const user = await getUser(req);
  if (!user) return errorResponse("No autenticado", 401);

  const db = serviceClient();

  const { data: profile } = await db
    .from("profiles")
    .select("is_global_admin")
    .eq("id", user.id)
    .single();
  if (!profile?.is_global_admin) return errorResponse("No autorizado", 403);

  let body: { post_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Body inválido");
  }
  const postId = typeof body.post_id === "string" ? body.post_id : "";
  if (!postId) return errorResponse("Falta 'post_id'");

  const { data: post, error: postError } = await db
    .from("posts")
    .select("id, title, excerpt, published_at")
    .eq("id", postId)
    .single();
  if (postError || !post) return errorResponse("Post no encontrado", 404);
  if (!post.published_at) return errorResponse("El post todavía es un borrador: publicalo antes de notificar");

  const notifTitle = `📰 ${post.title}`;
  const notifBody = (post.excerpt ?? "").slice(0, 160);

  const { data: allProfiles } = await db.from("profiles").select("id");
  const notifyUserIds = (allProfiles ?? []).map((p) => p.id as string);

  if (notifyUserIds.length) {
    await db.from("notifications").insert(
      notifyUserIds.map((user_id) => ({
        user_id,
        type: "post",
        title: notifTitle,
        body: notifBody,
        url: `/post/${post.id}`,
      }))
    );
  }

  const { data: tokens } = await db.from("push_tokens").select("token");
  const pushMessages: PushMessage[] = (tokens ?? []).map((t) => ({
    to: t.token as string,
    sound: "default",
    title: notifTitle,
    body: notifBody,
    data: { url: `paapp://post/${post.id}` },
    channelId: "posts",
  }));

  const sent = pushMessages.length ? await sendExpoPush(db, pushMessages) : 0;

  await db.from("posts").update({ notified_at: new Date().toISOString() }).eq("id", postId);

  return json({ sent });
});
