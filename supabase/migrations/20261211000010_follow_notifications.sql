-- Notificación al recibir un seguidor (2026-12-11): in-app ("X empezó a
-- seguirte") + push. No se repite si la misma persona ya te notificó en las
-- últimas 24 h (dejar de seguir y volver a seguir no spamea). Respeta
-- bloqueos en cualquier dirección.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('event_reminder', 'job_match', 'job_broadcast', 'post', 'mention', 'follow'));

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

  insert into notifications (user_id, type, title, body, url)
  values (new.followee_id, 'follow', n_title,
          case when f_user is not null then '@' || f_user || ' · Tocá para ver su perfil' else 'Tocá para ver su perfil' end,
          n_url);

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

drop trigger if exists follows_notify on public.follows;
create trigger follows_notify after insert on public.follows
  for each row execute function public.follows_notify_trg();
