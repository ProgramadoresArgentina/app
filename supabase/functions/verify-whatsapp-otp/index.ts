// verify-whatsapp-otp: verifica el OTP guardado en phone_otps y, si es válido,
// crea/encuentra el usuario en auth y devuelve un token_hash para la sesión.
// Sin verify_jwt: el usuario no está autenticado aún.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, errorResponse, json, rateLimit, serviceClient } from "../_shared/utils.ts";

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("54")) {
    if (digits.startsWith("549") && digits.length >= 12) return digits;
    if (!digits.startsWith("549") && digits.length >= 10) return "549" + digits.substring(2);
    return digits;
  }
  if (digits.startsWith("598")) {
    if (digits.startsWith("5980") && digits.length === 12) return "598" + digits.substring(4);
    return digits;
  }
  return digits;
}

async function hashOtp(otp: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(otp));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse("Método no permitido", 405);

  let phone: string, otp: string;
  try {
    ({ phone, otp } = await req.json());
  } catch {
    return errorResponse("Body inválido");
  }

  const raw = phone?.trim();
  const code = otp?.trim();
  if (!raw || !code) return errorResponse("Teléfono y código requeridos.");
  if (!/^\d{6}$/.test(code)) return errorResponse("El código debe tener 6 dígitos.");

  const normalized = normalizePhone(raw);

  // Rate limit por IP y por teléfono para frenar fuerza bruta
  const ip = req.headers.get("x-forwarded-for") ?? "unknown";
  if (!rateLimit(`verify:${normalized}`) || !rateLimit(`verify-ip:${ip}`)) {
    return errorResponse("Demasiados intentos. Esperá un minuto.", 429);
  }

  const db = serviceClient();

  const { data: record, error: fetchError } = await db
    .from("phone_otps")
    .select("otp_hash, expires_at")
    .eq("phone", normalized)
    .single();

  if (fetchError || !record) {
    return errorResponse("Código incorrecto o vencido.", 400);
  }

  if (new Date(record.expires_at) < new Date()) {
    await db.from("phone_otps").delete().eq("phone", normalized);
    return errorResponse("El código expiró. Pedí uno nuevo.", 400);
  }

  const submittedHash = await hashOtp(code);
  if (submittedHash !== record.otp_hash) {
    return errorResponse("Código incorrecto.", 400);
  }

  // OTP válido → eliminar para que sea de un solo uso
  await db.from("phone_otps").delete().eq("phone", normalized);

  // Crear sesión vía magic link (generamos nosotros, no se envía ningún email)
  const placeholderEmail = `phone_${normalized}@wa.placeholder.local`;

  const adminClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
    type: "magiclink",
    email: placeholderEmail,
    options: { shouldCreateUser: true },
  });

  if (linkError || !linkData) {
    console.error("generateLink error:", linkError);
    return errorResponse("Error al crear la sesión. Intentá de nuevo.", 500);
  }

  const tokenHash = linkData.properties?.hashed_token;
  if (!tokenHash) {
    console.error("hashed_token missing:", linkData);
    return errorResponse("Error al crear la sesión.", 500);
  }

  return json({ ok: true, token_hash: tokenHash, email: placeholderEmail });
});
