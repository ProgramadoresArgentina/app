/**
 * Reescribe links externos antes de que expo-router los resuelva.
 * Link público de un post (https://programadoresargentina.com/app/post/{id},
 * ver SHARE_BASE_URL) → /wall/{id}; perfil (/app/user/{id}) → /user/{id};
 * evento (/app/events/{id}) → /events/{id}.
 * El resto pasa sin cambios.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const m = /\/app\/post\/([0-9a-f-]{36})/i.exec(path);
    if (m) return `/wall/${m[1]}`;
    const u = /\/app\/user\/([0-9a-f-]{36})/i.exec(path);
    if (u) return `/user/${u[1]}`;
    const ev = /\/app\/events\/([0-9a-f-]{36})/i.exec(path);
    if (ev) return `/events/${ev[1]}`;
  } catch {
    // Ante cualquier error, seguimos con el path original.
  }
  return path;
}
