-- ════════════════════════════════════════════════════════════════
-- Seed de desarrollo — SOLO para entorno local
-- Crea usuarios en auth.users (login OTP local: cualquier código que
-- muestre Inbucket en http://127.0.0.1:54324)
-- ════════════════════════════════════════════════════════════════

-- Usuarios de prueba
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'ana@dev.com.ar',    crypt('password123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'bruno@dev.com.ar',  crypt('password123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '33333333-3333-3333-3333-333333333333', 'authenticated', 'authenticated', 'carla@dev.com.ar',  crypt('password123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '44444444-4444-4444-4444-444444444444', 'authenticated', 'authenticated', 'diego@dev.com.ar',  crypt('password123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now()
from auth.users where email like '%@dev.com.ar';

-- Perfiles
insert into public.profiles (id, username, display_name, bio, tech_stack, is_global_admin) values
  ('11111111-1111-1111-1111-111111111111', 'anadev',      'Ana Gómez',     'Frontend en una fintech de CABA. Fan de React y el mate amargo.', '{react,typescript,nextjs}', true),
  ('22222222-2222-2222-2222-222222222222', 'brunobackend','Bruno Paz',     'Backend dev en Córdoba. Go, Postgres y asados.', '{go,postgres,docker}', false),
  ('33333333-3333-3333-3333-333333333333', 'carla_ia',    'Carla Ruiz',    'ML engineer. Armando cosas con LLMs desde Rosario.', '{python,pytorch,llm}', false),
  ('44444444-4444-4444-4444-444444444444', 'eldiegote',   'Diego Sosa',    'Junior buscando primera oportunidad. Aprendiendo React Native.', '{javascript,react-native}', false);

-- Espacios temáticos (directorio público)
insert into public.conversations (id, type, title, description, topic, is_public, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'topic_space', 'Frontend', 'React, Vue, CSS y todo lo que corre en el navegador.', 'frontend', true, '11111111-1111-1111-1111-111111111111'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'topic_space', 'Backend', 'APIs, bases de datos, infra y arquitectura.', 'backend', true, '11111111-1111-1111-1111-111111111111'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'topic_space', 'Inteligencia Artificial', 'LLMs, ML clásico y herramientas de IA.', 'ia', true, '11111111-1111-1111-1111-111111111111'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'topic_space', 'Juniors y Primer Empleo', 'Consejos, CVs, entrevistas y acompañamiento.', 'juniors', true, '11111111-1111-1111-1111-111111111111');

insert into public.conversation_members (conversation_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'member'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'moderator'),
  ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000003', '33333333-3333-3333-3333-333333333333', 'moderator'),
  ('aaaaaaaa-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000004', '44444444-4444-4444-4444-444444444444', 'member');

-- Grupo privado
insert into public.conversations (id, type, title, description, created_by) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'group', 'Sub30 organizando meetup', 'Logística del próximo encuentro en Palermo.', '22222222-2222-2222-2222-222222222222');

insert into public.conversation_members (conversation_id, user_id, role) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'member');

-- DM entre Ana y Bruno
insert into public.conversations (id, type, created_by, dm_key, invite_code) values
  ('cccccccc-0000-0000-0000-000000000001', 'dm', '11111111-1111-1111-1111-111111111111',
   '11111111-1111-1111-1111-111111111111:22222222-2222-2222-2222-222222222222', null);

insert into public.conversation_members (conversation_id, user_id) values
  ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111'),
  ('cccccccc-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222');

-- Mensajes de ejemplo
insert into public.messages (conversation_id, sender_id, type, body, created_at) values
  ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'text', '¿Viste el RFC nuevo de React? Quiero probarlo en el proyecto.', now() - interval '2 hours'),
  ('cccccccc-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'text', 'Sí! Después te paso un ejemplo que armé. ¿Mate de por medio?', now() - interval '1 hour 50 minutes'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'text', 'Bienvenidos al espacio de Frontend 🎉 Preséntense y cuenten en qué andan.', now() - interval '1 day'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'text', 'Buenas! Backend acá de incógnito, vengo a aprender CSS de una vez por todas.', now() - interval '23 hours'),
  ('aaaaaaaa-0000-0000-0000-000000000004', '44444444-4444-4444-4444-444444444444', 'text', 'Hola gente, ¿algún consejo para la primera entrevista técnica? Estoy nerviosísimo.', now() - interval '5 hours'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'text', '¿Confirmamos la fecha del meetup? Tengo el lugar reservado para el jueves.', now() - interval '3 hours');

-- Bolsa de trabajo
insert into public.jobs (posted_by, title, company, description, seniority, stack, modality, location, salary_range, apply_url) values
  ('11111111-1111-1111-1111-111111111111', 'Frontend Developer React', 'Mercado Pago', 'Buscamos frontend con experiencia en React y TypeScript para el equipo de checkout. Trabajo híbrido en CABA, 3 días home office.', 'senior', '{react,typescript,jest}', 'hybrid', 'CABA, Argentina', 'USD 3000-4500', 'https://careers.example.com/mp-frontend'),
  ('11111111-1111-1111-1111-111111111111', 'Backend Go — Pagos', 'Ualá', 'API de pagos de alto tráfico. Go, Postgres, Kafka. Remoto desde cualquier provincia.', 'semi_senior', '{go,postgres,kafka}', 'remote', 'Remoto (Argentina)', 'ARS a convenir', 'https://careers.example.com/uala-go'),
  ('11111111-1111-1111-1111-111111111111', 'Trainee React Native', 'Globant', 'Programa de primeros pasos para juniors con ganas de mobile. Mentoría incluida.', 'junior', '{react-native,javascript}', 'remote', 'Remoto (LATAM)', null, 'https://careers.example.com/globant-trainee');

-- Un reporte de ejemplo para la cola de moderación
insert into public.reports (reporter_id, target_user_id, conversation_id, reason) values
  ('33333333-3333-3333-3333-333333333333', '44444444-4444-4444-4444-444444444444', 'aaaaaaaa-0000-0000-0000-000000000004', 'Spam de links en el espacio de juniors');
