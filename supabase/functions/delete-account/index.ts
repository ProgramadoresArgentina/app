// delete-account: eliminación de cuenta del usuario autenticado.
// Borra el usuario de auth.users; el resto cae en cascada (profiles → FK).
// Los mensajes enviados se eliminan junto al perfil (on delete cascade) —
// decisión de MVP documentada en DECISIONS.md.

import {
  corsHeaders,
  errorResponse,
  getUser,
  json,
  rateLimit,
  serviceClient,
} from "../_shared/utils.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse("Método no permitido", 405);

  const user = await getUser(req);
  if (!user) return errorResponse("No autenticado", 401);
  if (!rateLimit(`delete:${user.id}`)) return errorResponse("Demasiadas solicitudes", 429);

  let body: { confirm?: string };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Body inválido");
  }
  if (body.confirm !== "ELIMINAR") {
    return errorResponse('Confirmación requerida: enviá { "confirm": "ELIMINAR" }');
  }

  const db = serviceClient();
  const { error } = await db.auth.admin.deleteUser(user.id);
  if (error) return errorResponse("No se pudo eliminar la cuenta", 500);

  return json({ ok: true });
});
