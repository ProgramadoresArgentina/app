// sms-webhook: Supabase llama a este endpoint cuando necesita enviar un SMS OTP.
// Nosotros lo entregamos por WhatsApp via WPPConnect en lugar de SMS.
// verify_jwt = false, pero validamos con SUPABASE_WEBHOOK_SECRET.

import { corsHeaders, errorResponse, json } from "../_shared/utils.ts";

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse("Método no permitido", 405);

  // Validar que viene de Supabase
  const secret = Deno.env.get("SUPABASE_WEBHOOK_SECRET") ?? "";
  if (secret) {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (authHeader !== `Bearer ${secret}`) {
      return errorResponse("No autorizado", 401);
    }
  }

  let body: { phone?: string; otp?: string };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Body inválido");
  }

  const { phone, otp } = body;
  if (!phone || !otp) return errorResponse("phone y otp requeridos.");

  const wppUrl = Deno.env.get("WPPCONNECT_URL") ?? "";
  const wppToken = Deno.env.get("WPPCONNECT_TOKEN") ?? "";
  const wppSession = Deno.env.get("WPPCONNECT_SESSION") ?? "sandboxSession";

  if (!wppUrl || !wppToken) {
    return errorResponse("Servicio de WhatsApp no configurado.", 503);
  }

  const waId = normalizePhone(phone) + "@c.us";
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
    const text = await res.text().catch(() => "");
    console.error(`WPPConnect error (${res.status}): ${text}`);
    return errorResponse("Error al enviar WhatsApp.", 502);
  }

  return json({ ok: true });
});
