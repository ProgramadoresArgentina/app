import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function errorResponse(message: string, status = 400): Response {
  return json({ error: message }, status);
}

/** Cliente con service role: salta RLS, solo para validaciones del servidor. */
export function serviceClient(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}

/** Resuelve el usuario autenticado desde el header Authorization. */
export async function getUser(
  req: Request,
): Promise<{ id: string } | null> {
  const auth = req.headers.get("Authorization");
  if (!auth) return null;
  const client = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: auth } }, auth: { persistSession: false } },
  );
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id };
}

// ── Rate limiting básico (sliding window en memoria) ────────────
// Limitación conocida: el contador vive por aislado/instancia de la función,
// no es global entre instancias. Suficiente como primera barrera; ver
// PENDING.md para el upgrade a un contador compartido (tabla o Redis).
const hits = new Map<string, number[]>();

export function rateLimit(key: string): boolean {
  const max = Number(Deno.env.get("RATE_LIMIT_MAX_REQUESTS") ?? "60");
  const windowMs =
    Number(Deno.env.get("RATE_LIMIT_WINDOW_SECONDS") ?? "60") * 1000;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}
