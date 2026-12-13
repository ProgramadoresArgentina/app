-- 1. explore_public_groups con paginado (scroll infinito) y orden:
--    primero los grupos en los que NO estás, después los tuyos. Devuelve
--    además 5 miembros (avatares apilados) y la fecha de creación.
-- 2. Me gusta en comentarios (wall_comment_likes) + contador; los
--    comentarios se ordenan por likes (estilo Instagram).

drop function if exists public.explore_public_groups(text, int);
drop function if exists public.explore_public_groups(text, int, int);
create or replace function public.explore_public_groups(p_query text default null, p_limit int default 20, p_offset int default 0)
returns table (id uuid, title text, description text, avatar_key text, requires_approval boolean,
               member_count bigint, last_message_at timestamptz, is_member boolean, request_pending boolean,
               created_at timestamptz, member_preview jsonb)
language sql stable security definer set search_path = public as $$
  select * from (
    select c.id, c.title, c.description, c.avatar_key, coalesce(c.requires_approval, false) as requires_approval,
      (select count(*) from conversation_members m where m.conversation_id = c.id) as member_count,
      c.last_message_at,
      exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = auth.uid()) as is_member,
      exists (select 1 from membership_requests r where r.conversation_id = c.id and r.user_id = auth.uid() and r.status = 'pending') as request_pending,
      c.created_at,
      coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'display_name', p.display_name, 'avatar_key', p.avatar_key))
        from (select p.id, p.display_name, p.avatar_key
              from conversation_members m join profiles p on p.id = m.user_id
              where m.conversation_id = c.id
              order by (p.avatar_key is null), m.joined_at desc nulls last
              limit 5) p
      ), '[]'::jsonb) as member_preview
    from conversations c
    where c.type = 'group' and c.is_public
      and (p_query is null or p_query = '' or c.title ilike '%' || p_query || '%' or c.description ilike '%' || p_query || '%')
  ) g
  order by g.is_member asc, g.member_count desc, g.last_message_at desc nulls last, g.id
  limit greatest(1, least(p_limit, 50)) offset greatest(0, p_offset);
$$;
grant execute on function public.explore_public_groups(text, int, int) to authenticated;

create table if not exists public.wall_comment_likes (
  comment_id uuid not null references public.wall_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists wall_comment_likes_user_idx on public.wall_comment_likes (user_id);
alter table public.wall_comment_likes enable row level security;
drop policy if exists wcl_select on public.wall_comment_likes;
create policy wcl_select on public.wall_comment_likes for select to authenticated using (true);
drop policy if exists wcl_insert on public.wall_comment_likes;
create policy wcl_insert on public.wall_comment_likes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists wcl_delete on public.wall_comment_likes;
create policy wcl_delete on public.wall_comment_likes for delete to authenticated using (user_id = auth.uid());

alter table public.wall_comments add column if not exists likes_count int not null default 0;

create or replace function public.wall_comment_likes_count_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update wall_comments set likes_count = likes_count + 1 where id = new.comment_id;
  else
    update wall_comments set likes_count = greatest(0, likes_count - 1) where id = old.comment_id;
  end if;
  return null;
end $$;
drop trigger if exists wall_comment_likes_count on public.wall_comment_likes;
create trigger wall_comment_likes_count after insert or delete on public.wall_comment_likes
  for each row execute function public.wall_comment_likes_count_trg();

select pg_notify('pgrst', 'reload schema');

-- ── Notificación de comentario: la URL apunta al comentario ──────────
-- (/wall/<post>?comment=<id>) para que la app haga scroll y lo resalte.
create or replace function public.wall_comments_notify_trg()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  owner uuid;
  owner_user text;
  c_name text;
  n_title text;
  excerpt text := left(regexp_replace(coalesce(new.body, ''), '\s+', ' ', 'g'), 140);
  dest text := '/wall/' || new.post_id || '?comment=' || new.id;
begin
  select w.author_id, p.username into owner, owner_user
  from wall_posts w join profiles p on p.id = w.author_id where w.id = new.post_id;
  if owner is null or owner = new.author_id or is_blocked_between(owner, new.author_id) then
    return null;
  end if;
  if lower(owner_user) = any (extract_mentions(new.body)) then
    return null;
  end if;
  select display_name into c_name from profiles where id = new.author_id;
  n_title := coalesce(c_name, 'Alguien') || ' comentó tu publicación';
  insert into notifications (user_id, type, title, body, url, actor_id)
  values (owner, 'comment', n_title, excerpt, dest, new.author_id);
  perform push_to_user(owner, n_title, excerpt, 'paapp:/' || dest);
  return null;
exception when others then
  return null; -- nunca impedir comentar
end $$;
