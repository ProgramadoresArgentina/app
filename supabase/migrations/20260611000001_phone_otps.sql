-- Tabla para OTPs de WhatsApp. Solo accesible con service role (RLS bloquea todo).
create table public.phone_otps (
  phone      text        primary key,
  otp_hash   text        not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.phone_otps enable row level security;
-- Sin políticas públicas: solo el service role puede leer/escribir.
