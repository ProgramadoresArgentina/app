-- Datos públicos de un evento para la landing compartible
-- (https://programadoresargentina.com/app/events/{id}) — 2026-12-11.
-- Solo lo necesario para la previsualización; la RLS de events sigue
-- siendo solo para usuarios autenticados.

create or replace function public.event_share(p_id uuid)
returns table (
  id uuid,
  title text,
  description text,
  starts_at timestamptz,
  ends_at timestamptz,
  is_online boolean,
  location text,
  province text,
  saves bigint
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, left(e.description, 600), e.starts_at, e.ends_at, e.is_online,
         e.location, e.province,
         (select count(*) from event_rsvps r where r.event_id = e.id)
  from events e
  where e.id = p_id;
$$;

revoke all on function public.event_share(uuid) from public;
grant execute on function public.event_share(uuid) to anon, authenticated;
