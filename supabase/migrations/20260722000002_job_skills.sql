-- Preferencias de búsqueda laboral: skills que el usuario selecciona (del
-- catálogo de trabajo-api.programadoresargentina.com) para matchear ofertas
-- futuras. Los ids son los de esa API externa, no hay tabla local de skills.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS job_skill_ids integer[] NOT NULL DEFAULT '{}';

SELECT pg_notify('pgrst', 'reload schema');
