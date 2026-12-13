#!/usr/bin/env node
/**
 * Bots de prueba: usuarios reales (Lucía, Martín y Sofía, marcados "(bot)")
 * que actúan con su propia sesión, igual que la app: RPCs + RLS, así se
 * disparan triggers, notificaciones y push de verdad.
 *
 * Uso (desde app/):
 *   node scripts/test-bot.mjs setup            crea los bots, te siguen y arman "Grupo de pruebas 🤖" con vos adentro
 *   node scripts/test-bot.mjs chat [n]         n mensajes en el grupo (default 5), con "escribiendo…" antes de cada uno
 *   node scripts/test-bot.mjs typing [seg]     solo "escribiendo…" en el grupo (default 15 s), sin mandar nada
 *   node scripts/test-bot.mjs post [n]         n posts en el Muro (default 1); algunos te mencionan
 *   node scripts/test-bot.mjs like             likes + un comentario en tus últimos posts
 *   node scripts/test-bot.mjs dm               un bot te escribe por privado
 *   node scripts/test-bot.mjs demo             todo lo anterior, de una
 *   node scripts/test-bot.mjs cleanup          borra los bots (y lo que hicieron)
 *   Opción: --to <username>  a quién apuntan (default: el primer usuario que no es bot).
 *
 * Necesita la secret key de Supabase (solo para crear los usuarios bot y
 * abrirles sesión): variable SUPABASE_SECRET_KEY o archivo app/.env.bot
 * con SUPABASE_SECRET_KEY=... (está en .gitignore; no la commitees).
 */
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const statePath = join(appDir, 'scripts', '.test-bot.json');

function readEnv(file) {
  const p = join(appDir, file);
  if (!existsSync(p)) return {};
  return Object.fromEntries(
    readFileSync(p, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]),
  );
}
const env = { ...readEnv('.env'), ...readEnv('.env.bot'), ...process.env };
const URL = env.EXPO_PUBLIC_SUPABASE_URL;
const PUBLISHABLE = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const SECRET = env.SUPABASE_SECRET_KEY;
if (!URL || !PUBLISHABLE) throw new Error('Falta EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY en app/.env');
if (!SECRET) throw new Error('Falta SUPABASE_SECRET_KEY (variable de entorno o app/.env.bot)');

const admin = createClient(URL, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });

const BOTS = [
  { email: 'bot.lucia@bots.programadoresargentina.com', name: 'Lucía (bot)', bio: 'Frontend dev. Bot de pruebas 🤖' },
  { email: 'bot.martin@bots.programadoresargentina.com', name: 'Martín (bot)', bio: 'Backend con Go. Bot de pruebas 🤖' },
  { email: 'bot.sofia@bots.programadoresargentina.com', name: 'Sofía (bot)', bio: 'Data & IA. Bot de pruebas 🤖' },
];

const MESSAGES = [
  '¡Buenas! ¿Cómo va todo por acá? 👋',
  '¿Alguien probó React 20? El compilador anda joya 🚀',
  'Mañana hay meetup en Rosario, ¿quién se suma?',
  'Les dejo este link que está buenísimo: https://react.dev',
  'Jaja tal cual 😂',
  '¿Qué stack están usando en el laburo?',
  'Yo estoy con Node + Postgres, cero quejas.',
  'Recién terminé el deploy, se viene el finde tranqui 🍕',
  '¿Alguno tiene experiencia con Supabase Realtime?',
  'Buenísimo, gracias por compartir 🙌',
];
const POSTS = [
  '¡Conseguí mi primer laburo como dev! 🎉 Gracias a todos los del grupo por la ayuda.',
  'Tip del día: usen `git switch` en vez de `git checkout` para cambiar de rama. Más claro y menos sustos.',
  '¿Qué libro me recomiendan para arrancar con arquitectura de software? 📚',
  'Armé una guía para preparar entrevistas técnicas, ¿les sirve que la comparta?',
  'Hoy aprendí que `structuredClone` existe y no lo puedo creer 😅',
];
const COMMENTS = ['¡Muy bueno! 👏', 'Totalmente de acuerdo', 'Gracias por compartir 🙌', 'Jaja me pasó lo mismo'];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const loadState = () => (existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {});
const saveState = (s) => writeFileSync(statePath, JSON.stringify(s, null, 2));
const ok = (res, what) => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
};

/** Crea (si hace falta) el usuario bot y le abre una sesión propia. */
async function botSession(bot) {
  const users = ok(await admin.auth.admin.listUsers({ perPage: 1000 }), 'listUsers').users;
  let user = users.find((u) => u.email === bot.email);
  if (!user) {
    user = ok(
      await admin.auth.admin.createUser({ email: bot.email, email_confirm: true, user_metadata: { full_name: bot.name } }),
      'createUser',
    ).user;
  }
  const link = ok(await admin.auth.admin.generateLink({ type: 'magiclink', email: bot.email }), 'generateLink');
  const client = createClient(URL, PUBLISHABLE, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.verifyOtp({ type: 'magiclink', token_hash: link.properties.hashed_token });
  if (error || !data.session) throw new Error(`login bot ${bot.name}: ${error?.message ?? 'sin sesión'}`);
  client.realtime.setAuth(data.session.access_token);
  const profile = ok(await client.rpc('ensure_my_profile'), 'ensure_my_profile');
  if (profile.display_name !== bot.name || profile.bio !== bot.bio) {
    await client.from('profiles').update({ display_name: bot.name, bio: bot.bio }).eq('id', user.id);
  }
  // Crear grupos requiere ser suscriptor: los bots lo son (vía admin, el usuario no puede tocarlo).
  if (!profile.is_subscriber || !profile.onboarded_at) {
    ok(
      await admin.from('profiles').update({ is_subscriber: true, onboarded_at: profile.onboarded_at ?? new Date().toISOString() }).eq('id', user.id),
      'marcar suscriptor',
    );
  }
  return { ...bot, id: user.id, client, profile };
}

async function allBots() {
  const out = [];
  for (const b of BOTS) out.push(await botSession(b));
  return out;
}

async function target(bots) {
  const toIdx = process.argv.indexOf('--to');
  const username = toIdx > 0 ? process.argv[toIdx + 1] : null;
  const botIds = bots.map((b) => b.id);
  let q = admin.from('profiles').select('id, username, display_name').order('created_at', { ascending: true });
  if (username) q = q.eq('username', username.replace(/^@/, ''));
  const rows = ok(await q, 'profiles').filter((p) => !botIds.includes(p.id));
  if (!rows.length) throw new Error(username ? `No existe @${username}` : 'No encontré ningún usuario que no sea bot');
  return rows[0];
}

/** Manda "está escribiendo" por el mismo canal que la app durante `ms`. */
async function typing(bot, conversationId, ms) {
  const ch = bot.client.channel(`typing:${conversationId}`, { config: { broadcast: { self: false } } });
  await new Promise((resolve) => ch.subscribe((s) => s === 'SUBSCRIBED' && resolve()));
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await ch.send({
      type: 'broadcast',
      event: 'typing',
      payload: { user_id: bot.id, name: bot.profile.display_name, avatar_key: bot.profile.avatar_key },
    });
    await sleep(1500);
  }
  await bot.client.removeChannel(ch);
}

async function sendMessage(bot, conversationId, body, mentions = []) {
  ok(
    await bot.client.from('messages').insert({
      conversation_id: conversationId,
      sender_id: bot.id,
      type: 'text',
      body,
      mentions,
      client_id: randomUUID(),
    }),
    'enviar mensaje',
  );
}

async function setup(bots, me) {
  const state = loadState();
  for (const b of bots) {
    const r = await b.client.from('follows').insert({ follower_id: b.id, followee_id: me.id });
    if (r.error && r.error.code !== '23505') console.warn(`  follow ${b.name}: ${r.error.message}`);
  }
  console.log(`✓ Los 3 bots siguen a @${me.username}`);
  if (state.groupId) {
    const exists = ok(await admin.from('conversations').select('id').eq('id', state.groupId), 'grupo');
    if (exists.length) {
      console.log('✓ El grupo de pruebas ya existe');
      return state.groupId;
    }
  }
  const groupId = ok(
    await bots[0].client.rpc('create_group', {
      p_title: 'Grupo de pruebas 🤖',
      p_description: 'Grupo para probar mensajes, menciones y notificaciones con bots.',
      p_member_ids: [me.id, bots[1].id, bots[2].id],
      p_is_public: false,
    }),
    'create_group',
  );
  saveState({ ...state, groupId });
  console.log('✓ Grupo creado y te agregaron: "Grupo de pruebas 🤖"');
  await sendMessage(bots[0], groupId, `¡Bienvenido @${me.username}! Este grupo es para probar 🤖`, [me.id]);
  return groupId;
}

async function groupId(bots, me) {
  return loadState().groupId ?? (await setup(bots, me));
}

async function chat(bots, me, n) {
  const gid = await groupId(bots, me);
  for (let i = 0; i < n; i++) {
    const bot = pick(bots);
    const mention = Math.random() < 0.25;
    process.stdout.write(`  ${bot.name} escribiendo… `);
    await typing(bot, gid, 2500 + Math.random() * 2500);
    const body = mention ? `@${me.username} ${pick(MESSAGES)}` : pick(MESSAGES);
    await sendMessage(bot, gid, body, mention ? [me.id] : []);
    console.log(`→ "${body}"`);
    await sleep(800);
  }
  console.log(`✓ ${n} mensajes en el grupo de pruebas`);
}

async function typingOnly(bots, me, seconds) {
  const gid = await groupId(bots, me);
  console.log(`  ${bots[0].name} y ${bots[1].name} escribiendo ${seconds}s…`);
  await Promise.all([typing(bots[0], gid, seconds * 1000), typing(bots[1], gid, seconds * 1000)]);
  console.log('✓ Listo (no se mandó ningún mensaje)');
}

async function post(bots, me, n) {
  const texts = [...POSTS].sort(() => Math.random() - 0.5);
  for (let i = 0; i < n; i++) {
    const bot = bots[i % bots.length];
    const mention = Math.random() < 0.4;
    const text = texts[i % texts.length];
    const body = mention ? `${text} cc @${me.username}` : text;
    ok(await bot.client.from('wall_posts').insert({ author_id: bot.id, body }), 'crear post');
    console.log(`  ${bot.name} publicó: "${body}"`);
  }
  console.log(`✓ ${n} post(s) en el Muro`);
}

async function like(bots, me) {
  const posts = ok(
    await admin.from('wall_posts').select('id, body').eq('author_id', me.id).order('created_at', { ascending: false }).limit(3),
    'tus posts',
  );
  if (!posts.length) {
    console.log('  No tenés posts todavía: publicá uno en el Muro y volvé a correr "like".');
    return;
  }
  for (const p of posts) {
    for (const b of bots) {
      const r = await b.client.from('wall_likes').insert({ post_id: p.id, user_id: b.id });
      if (r.error && r.error.code !== '23505') console.warn(`  like: ${r.error.message}`);
    }
  }
  const bot = pick(bots);
  ok(await bot.client.from('wall_comments').insert({ post_id: posts[0].id, author_id: bot.id, body: pick(COMMENTS) }), 'comentar');
  console.log(`✓ Likes de los 3 bots en tus últimos ${posts.length} post(s) y un comentario de ${bot.name}`);
}

async function dm(bots, me) {
  const bot = bots[0];
  const convId = ok(await bot.client.rpc('create_dm', { p_other_user: me.id }), 'create_dm');
  await typing(bot, convId, 3000);
  await sendMessage(bot, convId, '¡Hola! Te escribo por privado para probar los DMs 👋');
  console.log(`✓ ${bot.name} te mandó un mensaje privado`);
}

async function cleanup() {
  const users = ok(await admin.auth.admin.listUsers({ perPage: 1000 }), 'listUsers').users;
  for (const b of BOTS) {
    const u = users.find((x) => x.email === b.email);
    if (!u) continue;
    const r = await admin.auth.admin.deleteUser(u.id);
    console.log(r.error ? `✗ ${b.name}: ${r.error.message}` : `✓ ${b.name} borrado`);
  }
  saveState({});
}

const [cmd = 'demo', arg] = process.argv.slice(2).filter((a, i, all) => a !== '--to' && all[i - 1] !== '--to');
const num = (d) => (arg && /^\d+$/.test(arg) ? Number(arg) : d);

if (cmd === 'cleanup') {
  await cleanup();
} else {
  const bots = await allBots();
  const me = await target(bots);
  console.log(`Bots apuntando a @${me.username} (${me.display_name})`);
  switch (cmd) {
    case 'setup': await setup(bots, me); break;
    case 'chat': await chat(bots, me, num(5)); break;
    case 'typing': await typingOnly(bots, me, num(15)); break;
    case 'post': await post(bots, me, num(1)); break;
    case 'like': await like(bots, me); break;
    case 'dm': await dm(bots, me); break;
    case 'demo':
      await setup(bots, me);
      await post(bots, me, 2);
      await like(bots, me);
      await dm(bots, me);
      await chat(bots, me, 4);
      break;
    default:
      console.log('Comandos: setup | chat [n] | typing [seg] | post [n] | like | dm | demo | cleanup  (--to <username>)');
  }
}
process.exit(0);
