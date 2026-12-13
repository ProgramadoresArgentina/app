-- Quién generó cada notificación (2026-12-12), para mostrar su avatar en el
-- centro de notificaciones. Lo llenan los triggers de menciones y de
-- seguidores; recordatorios de eventos, trabajos y posts editoriales no
-- tienen actor (siguen con su ícono).

alter table public.notifications
  add column if not exists actor_id uuid references public.profiles(id) on delete set null;

create or replace function public.notify_wall_mentions(
  p_author uuid, p_post uuid, p_new text, p_old text, p_where text
) returns void language plpgsql security definer set search_path = public as $$
declare
  author_name text;
  excerpt text := left(regexp_replace(coalesce(p_new, ''), '\s+', ' ', 'g'), 140);
  batch jsonb;
begin
  select display_name into author_name from profiles where id = p_author;

  create temp table if not exists _mentioned (user_id uuid) on commit drop;
  delete from _mentioned where true; -- pg_safeupdate exige WHERE
  insert into _mentioned
  select p.id from profiles p
  where lower(p.username) = any (extract_mentions(p_new))
    and not (lower(p.username) = any (extract_mentions(p_old)))
    and p.id <> p_author
    and not exists (
      select 1 from blocked_users b
      where (b.blocker_id = p.id and b.blocked_id = p_author)
         or (b.blocker_id = p_author and b.blocked_id = p.id)
    );

  insert into notifications (user_id, type, title, body, url, actor_id)
  select m.user_id, 'mention', coalesce(author_name, 'Alguien') || ' te mencionó en ' || p_where, excerpt, '/wall/' || p_post, p_author
  from _mentioned m;

  select jsonb_agg(jsonb_build_object(
    'to', pt.token,
    'sound', 'default',
    'title', coalesce(author_name, 'Alguien') || ' te mencionó en ' || p_where,
    'body', excerpt,
    'data', jsonb_build_object('url', 'paapp://wall/' || p_post)
  )) into batch
  from _mentioned m join push_tokens pt on pt.user_id = m.user_id;

  if batch is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := batch
    );
  end if;
end $$;

create or replace function public.follows_notify_trg()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  f_name text;
  f_user text;
  n_title text;
  n_url text := '/user/' || new.follower_id;
  batch jsonb;
begin
  if exists (
    select 1 from blocked_users b
    where (b.blocker_id = new.followee_id and b.blocked_id = new.follower_id)
       or (b.blocker_id = new.follower_id and b.blocked_id = new.followee_id)
  ) then
    return null;
  end if;

  if exists (
    select 1 from notifications n
    where n.user_id = new.followee_id and n.type = 'follow' and n.url = n_url
      and n.created_at > now() - interval '24 hours'
  ) then
    return null;
  end if;

  select display_name, username into f_name, f_user from profiles where id = new.follower_id;
  n_title := coalesce(f_name, 'Alguien') || ' empezó a seguirte';

  insert into notifications (user_id, type, title, body, url, actor_id)
  values (new.followee_id, 'follow', n_title,
          case when f_user is not null then '@' || f_user || ' · Tocá para ver su perfil' else 'Tocá para ver su perfil' end,
          n_url, new.follower_id);

  select jsonb_agg(jsonb_build_object(
    'to', pt.token,
    'sound', 'default',
    'title', n_title,
    'body', 'Tocá para ver su perfil',
    'data', jsonb_build_object('url', 'paapp://user/' || new.follower_id)
  )) into batch
  from push_tokens pt where pt.user_id = new.followee_id;

  if batch is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := batch
    );
  end if;
  return null;
exception when others then
  -- Una notificación fallida nunca debe impedir seguir a alguien.
  return null;
end $$;

-- Backfill: seguidores (la url es /user/{id}) y menciones en posts del Muro.
update public.notifications n
set actor_id = substring(n.url from '^/user/([0-9a-f-]{36})$')::uuid
where n.type = 'follow' and n.actor_id is null
  and n.url ~ '^/user/[0-9a-f-]{36}$'
  and exists (select 1 from public.profiles p where p.id = substring(n.url from '^/user/([0-9a-f-]{36})$')::uuid);

update public.notifications n
set actor_id = w.author_id
from public.wall_posts w
where n.type = 'mention' and n.actor_id is null
  and n.title like '%te mencionó en un post'
  and n.url = '/wall/' || w.id;
