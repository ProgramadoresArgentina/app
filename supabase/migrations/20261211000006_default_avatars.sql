-- Avatar por defecto al azar (2026-12-11). Los 15 presets viven en el bucket
-- media bajo avatars/00000000-0000-0000-0000-000000000000/ (formato que
-- get-media-url ya acepta). Fuente: app/assets/avatars/avatar-NN.png.
create or replace function public.random_preset_avatar()
returns text language sql volatile as $$
  select 'avatars/00000000-0000-0000-0000-000000000000/00000000-0000-4000-8000-0000000000'
         || lpad((1 + floor(random() * 15))::int::text, 2, '0') || '.png';
$$;

create or replace function public.profiles_default_avatar()
returns trigger language plpgsql as $$
begin
  if new.avatar_key is null then
    new.avatar_key := public.random_preset_avatar();
  end if;
  return new;
end $$;

drop trigger if exists profiles_default_avatar on public.profiles;
create trigger profiles_default_avatar before insert on public.profiles
  for each row execute function public.profiles_default_avatar();

update public.profiles set avatar_key = public.random_preset_avatar() where avatar_key is null;
