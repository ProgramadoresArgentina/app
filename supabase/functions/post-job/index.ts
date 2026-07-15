// post-job: API de ingesta de empleos.
//
//   POST { message: string, phones?: string[] | null }
//
// - `message`: el empleo completo como texto (descripción + link juntos).
// - `phones` con números: se matchean contra auth.users.phone; los usuarios
//   que coinciden reciben push dirigido y el empleo entra en su sección
//   "encajaron con tu perfil" (job_post_matches).
// - `phones` null/ausente: push de empleo nuevo a toda la comunidad.
//
// Auth: Authorization: Bearer <JOBS_API_KEY | SUPABASE_SERVICE_ROLE_KEY>.

import { errorResponse, json, serviceClient } from "../_shared/utils.ts";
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

  const auth = req.headers.get("Authorization") ?? "";
  const secret = Deno.env.get("JOBS_API_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) return errorResponse("No autorizado", 401);

  let body: { message?: unknown; phones?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Body inválido");
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return errorResponse("Falta 'message' (texto del empleo)");
  const phones =
    Array.isArray(body.phones) && body.phones.length
      ? body.phones.filter((p): p is string => typeof p === "string")
      : null;

  const db = serviceClient();

  const { data: job, error: insertError } = await db
    .from("job_posts")
    .insert({ message, phones })
    .select("id")
    .single();
  if (insertError || !job) {
    return errorResponse(insertError?.message ?? "No se pudo crear el empleo", 500);
  }

  // Con phones: matchear usuarios y registrar el match.
  let targetUserIds: string[] | null = null;
  if (phones) {
    const { data: matches, error: matchError } = await db.rpc("users_by_phone", {
      p_phones: phones,
    });
    if (matchError) {
      return errorResponse(`Empleo creado (${job.id}) pero falló el match: ${matchError.message}`, 500);
    }
    targetUserIds = ((matches ?? []) as Array<{ user_id: string }>).map((m) => m.user_id);
    if (targetUserIds.length) {
      await db
        .from("job_post_matches")
        .upsert(targetUserIds.map((user_id) => ({ job_post_id: job.id, user_id })));
    }
  }

  // Tokens: dirigidos al match, o broadcast si phones es null.
  if (targetUserIds && targetUserIds.length === 0) {
    return json({ job_id: job.id, matched: 0, sent: 0 });
  }

  const notifTitle = targetUserIds ? "💼 Un empleo encaja con tu perfil" : "💼 Nuevo empleo en la comunidad";

  // Notificación in-app: queda en el centro de notificaciones aunque el push
  // no llegue (Expo Go, permisos denegados, etc). Broadcast = toda la
  // comunidad, no solo quienes tienen push token.
  let notifyUserIds = targetUserIds;
  if (!notifyUserIds) {
    const { data: allProfiles } = await db.from("profiles").select("id");
    notifyUserIds = (allProfiles ?? []).map((p) => p.id as string);
  }
  if (notifyUserIds.length) {
    await db.from("notifications").insert(
      notifyUserIds.map((user_id) => ({
        user_id,
        type: targetUserIds ? "job_match" : "job_broadcast",
        title: notifTitle,
        body: message.slice(0, 160),
        url: "/(tabs)/jobs",
      }))
    );
  }

  let tokensQuery = db.from("push_tokens").select("user_id, token");
  if (targetUserIds) tokensQuery = tokensQuery.in("user_id", targetUserIds);
  const { data: tokens } = await tokensQuery;

  const pushMessages: PushMessage[] = (tokens ?? []).map((t) => ({
    to: t.token,
    sound: "default",
    title: notifTitle,
    body: message.slice(0, 160),
    data: { url: "paapp://jobs" },
    channelId: "jobs",
  }));

  const sent = pushMessages.length ? await sendExpoPush(db, pushMessages) : 0;
  return json({ job_id: job.id, matched: targetUserIds?.length ?? null, sent });
});
