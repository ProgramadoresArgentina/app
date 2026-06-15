// Entry point del Edge Runtime en self-hosted.
// Recibe todas las requests y despacha al worker de la función correcta.
// La ruta /functions/v1/{nombre} llega acá sin el prefijo ya que Kong
// lo strip-ea, entonces req.url.pathname = "/{nombre}/..."

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);

  if (url.pathname === "/_internal/health") {
    return new Response(JSON.stringify({ status: "ok" }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const parts = url.pathname.replace(/^\/+/, "").split("/");
  const functionName = parts[0];

  if (!functionName) {
    return new Response("Not Found", { status: 404 });
  }

  const servicePath = `/home/deno/functions/${functionName}`;

  try {
    const worker = await EdgeRuntime.userWorkers.create({
      servicePath,
      memoryLimitMb: 150,
      workerTimeoutMs: 30_000,
      noModuleCache: false,
      importMapPath: null,
      envVars: Object.entries(Deno.env.toObject()),
    });

    return await worker.fetch(req);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
