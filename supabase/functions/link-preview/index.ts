// link-preview: obtiene metadatos OG de una URL para mostrar previews en el chat.
import { corsHeaders, errorResponse, json, rateLimit } from "../_shared/utils.ts";

function getMeta(html: string, property: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`, 'i'),
    new RegExp(`<meta[^>]+name=["']${property.replace('og:', '')}["'][^>]+content=["']([^"']+)["']`, 'i'),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

function getTitle(html: string): string | null {
  return getMeta(html, 'og:title') ??
    html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse("Método no permitido", 405);

  let url: string;
  try {
    ({ url } = await req.json());
  } catch {
    return errorResponse("Body inválido");
  }
  if (!url?.startsWith("http")) return errorResponse("URL inválida");

  const ip = req.headers.get("x-forwarded-for") ?? "unknown";
  if (!rateLimit(`link:${ip}`)) return errorResponse("Demasiadas solicitudes", 429);

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; PAAppBot/1.0)",
        Accept: "text/html",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return errorResponse("No se pudo cargar la URL", 400);

    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("text/html")) return errorResponse("No es HTML", 400);

    const html = await res.text();
    const title = getTitle(html);
    const description = getMeta(html, "og:description") ?? getMeta(html, "description");
    const image = getMeta(html, "og:image");
    const siteName = getMeta(html, "og:site_name");
    const domain = new URL(url).hostname.replace(/^www\./, "");

    return json({ title, description, image, siteName, domain, url });
  } catch (e) {
    return errorResponse("No se pudo obtener la preview", 400);
  }
});
