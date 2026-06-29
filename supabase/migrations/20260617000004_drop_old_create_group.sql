drop function if exists public.create_group(text, text, uuid[]);

select pg_notify('pgrst', 'reload schema');
