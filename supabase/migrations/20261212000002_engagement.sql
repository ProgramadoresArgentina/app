-- Engagement (2026-12-12):
--  1. Notificaciones de comentarios y de "me gusta" (agrupados) en tus publicaciones.
--  2. Onboarding: profiles.onboarded_at. Además, is_subscriber deja de ser editable por el usuario.
--  3. Descubrir: suggested_people(), explore_public_groups(), join_public_group().
--  4. Reacciones rápidas en publicaciones (wall_reactions: 🔥 👏 😂).
--  5. Resumen semanal: send_weekly_digest() los viernes 12:00 (Argentina).

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('event_reminder', 'job_match', 'job_broadcast', 'post', 'mention', 'follow', 'like', 'comment', 'digest'));

-- Push a los tokens de un usuario (helper).
create or replace function public.push_to_user(p_user uuid, p_title text, p_body text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare batch jsonb;
begin
  select jsonb_agg(jsonb_build_object('to', pt.token, 'sound', 'default', 'title', p_title, 'body', p_body,
                                      'data', jsonb_build_object('url', p_url)))
  into batch from push_tokens pt where pt.user_id = p_user;
  if batch is not null then
    perform net.http_post(url := 'https://exp.host/--/api/v2/push/send',
                          headers := '{"Content-Type": "application/json"}'::jsonb, body := batch);
  end if;
end $$;
revoke all on function public.push_to_user(uuid, text, text, text) from public, anon, authenticated;

-- is_blocked_between(a, b) ya existe (bloqueo en cualquier dirección).

-- ── 1a. Comentario en tu publicación ─────────────────────────────────
create or replace function public.wall_comments_notify_trg()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  owner uuid;
  owner_user text;
  c_name text;
  n_title text;
  excerpt text := left(regexp_replace(coalesce(new.body, ''), '\s+', ' ', 'g'), 140);
begin
  select w.author_id, p.username into owner, owner_user
  from wall_posts w join profiles p on p.id = w.author_id where w.id = new.post_id;
  if owner is null or owner = new.author_id or is_blocked_between(owner, new.author_id) then
    return null;
  end if;
  -- Si en el comentario lo mencionan, ya le llega la notificación de mención.
  if lower(owner_user) = any (extract_mentions(new.body)) then
    return null;
  end if;
  select display_name into c_name from profiles where id = new.author_id;
  n_title := coalesce(c_name, 'Alguien') || ' comentó tu publicación';
  insert into notifications (user_id, type, title, body, url, actor_id)
  values (owner, 'comment', n_title, excerpt, '/wall/' || new.post_id, new.author_id);
  perform push_to_user(owner, n_title, excerpt, 'paapp://wall/' || new.post_id);
  return null;
exception when others then
  return null; -- nunca impedir comentar
end $$;

drop trigger if exists wall_comments_notify on public.wall_comments;
create trigger wall_comments_notify after insert on public.wall_comments
  for each row execute function public.wall_comments_notify_trg();

-- ── 1b. Me gusta en tu publicación (agrupado) ────────────────────────
-- Mientras no la veas, una sola notificación por publicación que se
-- actualiza: "Lucía y 3 más le dieron me gusta a tu publicación". Push solo
-- con el primer like del grupo (no spamea).
create or replace function public.wall_likes_notify_trg()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  owner uuid;
  l_name text;
  others int;
  n_url text := '/wall/' || new.post_id;
  n_title text;
  existing uuid;
begin
  select author_id into owner from wall_posts where id = new.post_id;
  if owner is null or owner = new.user_id or is_blocked_between(owner, new.user_id) then
    return null;
  end if;
  select display_name into l_name from profiles where id = new.user_id;
  select count(*) - 1 into others from wall_likes where post_id = new.post_id and user_id <> owner;
  n_title := coalesce(l_name, 'Alguien')
    || case when others > 0 then ' y ' || others || ' más le dieron' else ' le dio' end
    || ' me gusta a tu publicación';

  select id into existing from notifications
  where user_id = owner and type = 'like' and url = n_url and read_at is null
  order by created_at desc limit 1;

  if existing is not null then
    update notifications set title = n_title, actor_id = new.user_id, created_at = now()
    where id = existing;
  else
    insert into notifications (user_id, type, title, body, url, actor_id)
    values (owner, 'like', n_title, null, n_url, new.user_id);
    perform push_to_user(owner, n_title, 'Tocá para ver tu publicación', 'paapp://wall/' || new.post_id);
  end if;
  return null;
exception when others then
  return null;
end $$;

drop trigger if exists wall_likes_notify on public.wall_likes;
create trigger wall_likes_notify after insert on public.wall_likes
  for each row execute function public.wall_likes_notify_trg();

-- ── 2. Onboarding + is_subscriber protegido ──────────────────────────
alter table public.profiles add column if not exists onboarded_at timestamptz;

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid())
  with check (
    id = auth.uid()
    and is_global_admin = (select p.is_global_admin from profiles p where p.id = auth.uid())
    and is_subscriber = (select p.is_subscriber from profiles p where p.id = auth.uid())
  );

-- ── 3a. Gente para seguir ────────────────────────────────────────────
-- Puntaje: misma provincia (+3), rol en común (+2), te sigue (+4),
-- perfil completo (+1), activo en la última semana (+1).
create or replace function public.suggested_people(p_limit int default 12)
returns table (id uuid, username text, display_name text, avatar_key text, province text, role text, reason text)
language sql stable security definer set search_path = public as $$
  with me as (select p.id, p.province, p.tech_stack from profiles p where p.id = auth.uid())
  select p.id, p.username::text, p.display_name, p.avatar_key, p.province, p.tech_stack[1],
    case
      when exists (select 1 from follows f where f.follower_id = p.id and f.followee_id = me.id) then 'Te sigue'
      when p.province = me.province and me.province <> 'Argentina' then 'También de ' || p.province
      when p.tech_stack[1] is not null and p.tech_stack[1] = me.tech_stack[1] then 'También ' || p.tech_stack[1]
      else 'Activo en la comunidad'
    end
  from profiles p, me
  where p.id <> me.id
    and not exists (select 1 from follows f where f.follower_id = me.id and f.followee_id = p.id)
    and not is_blocked_between(me.id, p.id)
  order by
    (case when exists (select 1 from follows f where f.follower_id = p.id and f.followee_id = me.id) then 4 else 0 end)
    + (case when p.province = me.province and me.province <> 'Argentina' then 3 else 0 end)
    + (case when p.tech_stack[1] is not null and p.tech_stack[1] = me.tech_stack[1] then 2 else 0 end)
    + (case when p.bio is not null and p.bio <> '' then 1 else 0 end)
    + (case when p.last_seen_at > now() - interval '7 days' then 1 else 0 end) desc,
    p.last_seen_at desc nulls last
  limit greatest(1, least(p_limit, 50));
$$;
grant execute on function public.suggested_people(int) to authenticated;

-- ── 3b. Grupos públicos para explorar ────────────────────────────────
create or replace function public.explore_public_groups(p_query text default null, p_limit int default 30)
returns table (id uuid, title text, description text, avatar_key text, requires_approval boolean,
               member_count bigint, last_message_at timestamptz, is_member boolean, request_pending boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.title, c.description, c.avatar_key, coalesce(c.requires_approval, false),
    (select count(*) from conversation_members m where m.conversation_id = c.id),
    c.last_message_at,
    exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = auth.uid()),
    exists (select 1 from membership_requests r where r.conversation_id = c.id and r.user_id = auth.uid() and r.status = 'pending')
  from conversations c
  where c.type = 'group' and c.is_public
    and (p_query is null or p_query = '' or c.title ilike '%' || p_query || '%' or c.description ilike '%' || p_query || '%')
  order by (select count(*) from conversation_members m where m.conversation_id = c.id) desc, c.last_message_at desc
  limit greatest(1, least(p_limit, 50));
$$;
grant execute on function public.explore_public_groups(text, int) to authenticated;

-- Unirse a un grupo público sin aprobación (si requiere, usar request_group_access).
create or replace function public.join_public_group(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from conversations where id = p_conversation_id and type = 'group'
                 and is_public and not coalesce(requires_approval, false)) then
    raise exception 'Este grupo no es público o requiere aprobación';
  end if;
  insert into conversation_members (conversation_id, user_id, role)
  values (p_conversation_id, auth.uid(), 'member')
  on conflict do nothing;
end $$;
grant execute on function public.join_public_group(uuid) to authenticated;

-- ── 4. Reacciones rápidas ────────────────────────────────────────────
create table if not exists public.wall_reactions (
  post_id uuid not null references public.wall_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '👏', '😂')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, emoji)
);
alter table public.wall_reactions enable row level security;
drop policy if exists wall_reactions_select on public.wall_reactions;
create policy wall_reactions_select on public.wall_reactions for select to authenticated using (true);
drop policy if exists wall_reactions_insert on public.wall_reactions;
create policy wall_reactions_insert on public.wall_reactions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists wall_reactions_delete on public.wall_reactions;
create policy wall_reactions_delete on public.wall_reactions for delete to authenticated using (user_id = auth.uid());

-- ── 5. Resumen semanal (viernes) ─────────────────────────────────────
create or replace function public.send_weekly_digest()
returns int language plpgsql security definer set search_path = public as $$
declare
  r record;
  parts text[];
  n_body text;
  sent int := 0;
begin
  for r in
    select p.id, p.province,
      (select count(*) from follows f where f.followee_id = p.id and f.created_at > now() - interval '7 days') as new_followers,
      (select count(*) from wall_posts w join follows f on f.followee_id = w.author_id and f.follower_id = p.id
        where w.created_at > now() - interval '7 days') as posts,
      (select count(*) from wall_likes l join wall_posts w on w.id = l.post_id
        where w.author_id = p.id and l.user_id <> p.id and l.created_at > now() - interval '7 days') as likes,
      (select count(*) from events e where e.starts_at between now() and now() + interval '7 days'
        and (e.is_online or e.province = p.province or p.province = 'Argentina')) as events
    from profiles p
  loop
    parts := array[]::text[];
    if r.new_followers > 0 then parts := parts || (r.new_followers || case when r.new_followers = 1 then ' seguidor nuevo' else ' seguidores nuevos' end); end if;
    if r.likes > 0 then parts := parts || (r.likes || case when r.likes = 1 then ' me gusta' else ' me gusta' end || ' en tus publicaciones'); end if;
    if r.posts > 0 then parts := parts || (r.posts || case when r.posts = 1 then ' publicación' else ' publicaciones' end || ' de gente que seguís'); end if;
    if r.events > 0 then parts := parts || (r.events || case when r.events = 1 then ' evento' else ' eventos' end || ' en los próximos días'); end if;
    continue when cardinality(parts) = 0;

    n_body := array_to_string(parts, ' · ');
    insert into notifications (user_id, type, title, body, url)
    values (r.id, 'digest', '📬 Tu resumen de la semana', n_body, '/(tabs)/chats');
    perform push_to_user(r.id, '📬 Tu resumen de la semana', n_body, 'paapp://wall');
    sent := sent + 1;
  end loop;
  return sent;
end $$;
revoke all on function public.send_weekly_digest() from public, anon, authenticated;

-- Viernes 12:00 de Argentina (UTC-3) = 15:00 UTC.
select cron.unschedule('weekly-digest') where exists (select 1 from cron.job where jobname = 'weekly-digest');
select cron.schedule('weekly-digest', '0 15 * * 5', 'select public.send_weekly_digest()');

select pg_notify('pgrst', 'reload schema');
