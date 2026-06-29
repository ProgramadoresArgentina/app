// send-whatsapp-otp: genera un OTP de 6 dígitos propio, lo guarda en phone_otps
// y lo envía por WPPConnect. Sin verify_jwt: el usuario no está autenticado aún.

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

function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

async function hashOtp(otp: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(otp));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse("Método no permitido", 405);

  let phone: string;
  try {
    ({ phone } = await req.json());
  } catch {
    return errorResponse("Body inválido");
  }

  const raw = phone?.trim();
  if (!raw) return errorResponse("Número de teléfono requerido.");

  const normalized = normalizePhone(raw);
  if (normalized.length < 10) return errorResponse("Número inválido.");

  if (!rateLimit(`otp:${normalized}`)) {
    return errorResponse("Demasiados intentos. Esperá un minuto.", 429);
  }

  const otp = generateOtp();
  const otpHash = await hashOtp(otp);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const db = serviceClient();
  const { error: dbError } = await db.from("phone_otps").upsert({
    phone: normalized,
    otp_hash: otpHash,
    expires_at: expiresAt,
  });

  if (dbError) {
    console.error("DB upsert error:", dbError);
    return errorResponse("Error al guardar el código. Intentá de nuevo.", 500);
  }

  const wppUrl = Deno.env.get("WPPCONNECT_URL") ?? "";
  const wppToken = Deno.env.get("WPPCONNECT_TOKEN") ?? "";
  const wppSession = Deno.env.get("WPPCONNECT_SESSION") ?? "sandboxSession";

  if (!wppUrl || !wppToken) {
    return errorResponse("Servicio de WhatsApp no configurado.", 503);
  }

  // Si el destino es el propio número de la sesión WPPConnect, no se puede
  // enviar por WhatsApp. Devolvemos el código en la respuesta para uso de dev.
  const ownPhone = Deno.env.get("WPPCONNECT_OWN_PHONE") ?? "";
  if (ownPhone && normalized === ownPhone) {
    console.log(`[dev] OTP para número propio ${normalized}: ${otp}`);
    return json({ ok: true, _dev_code: otp });
  }

  const waId = normalized + "@c.us";
  const message =
    `🔐 Tu código de acceso a *Programadores Argentina* es:\n\n*${otp}*\n\nVálido por 10 minutos. No lo compartas con nadie.`;

  const res = await fetch(`${wppUrl}/api/${wppSession}/send-message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${wppToken}`,
    },
    body: JSON.stringify({ phone: waId, isGroup: false, message }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`WPPConnect error (${res.status}): ${body}`);
    // Rollback OTP para no dejar basura en DB
    await db.from("phone_otps").delete().eq("phone", normalized);
    return errorResponse(
      "No pudimos enviarte el código. Verificá que el número esté activo en WhatsApp.",
      400,
    );
  }

  return json({ ok: true });
});
