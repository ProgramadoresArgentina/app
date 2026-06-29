-- Asegurar que mention_all existe (idempotente) y forzar reload del schema cache de PostgREST
alter table public.messages
  add column if not exists mention_all boolean not null default false;

-- Agregar comentario dispara evento de cambio de schema → PostgREST recarga su cache
comment on column public.messages.mention_all is '@todos mention flag';

-- Notificar a PostgREST para forzar reload inmediato
select pg_notify('pgrst', 'reload schema');
