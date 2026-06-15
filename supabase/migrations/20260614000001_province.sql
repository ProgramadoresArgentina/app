-- Add province and looking_for_work to profiles.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS province TEXT NOT NULL DEFAULT 'Argentina';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS looking_for_work BOOLEAN NOT NULL DEFAULT false;
