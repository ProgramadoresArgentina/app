-- Repair missing columns that exist in migrations but not in the DB
alter table public.profiles
  add column if not exists looking_for_work boolean not null default false,
  add column if not exists province text;

select pg_notify('pgrst', 'reload schema');
