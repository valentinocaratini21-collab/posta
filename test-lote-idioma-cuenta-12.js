// test-lote-idioma-cuenta-12.js — LOTE IDIOMA-CUENTA-12 (2026-12-14).
// La casa ES 12 tenia el digest con post_lang='en': desde
// PUERTA-COLA-CAPTION v1555 su posteo en espanol 897 (sale hoy
// 2026-12-15T00:00:00Z) quedaba retenido como «spanish leak» y no
// salia. No existia puerta admin para corregir el idioma de contenido
// de una cuenta. Este lote la crea (POST/GET
// /api/admin/client/:id/content-lang -> clientDigest.setPostLang,
// unica fuente de scheduleLintForPost y de captionGateBeforePublish)
// y blinda la correccion contra la re-siembra de applyTrialLang.
// La vara no se toca: una cuenta EN con caption ES sigue retenida.
'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const clientDigest = require('./client-digest.js');
const { captionGateBeforePublish } = require('./scheduler.js');
const gen = require('./generator.js');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name, extra || ''); }
}

function freshDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, lang TEXT DEFAULT 'es');
    CREATE TABLE profiles (user_id INTEGER PRIMARY KEY, business_name TEXT DEFAULT '', ig_username TEXT DEFAULT '', category TEXT DEFAULT '');
    CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER, caption TEXT DEFAULT '', hashtags TEXT DEFAULT '',
      scheduled_at TEXT, status TEXT DEFAULT 'scheduled', media_type TEXT DEFAULT 'image',
      needs_review INTEGER DEFAULT 0, source TEXT DEFAULT '', week_key TEXT DEFAULT '', error TEXT DEFAULT '');
    CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, session_id TEXT DEFAULT '', name TEXT, props TEXT DEFAULT '');
    INSERT INTO users (id, lang) VALUES (12, 'es'), (138, 'en'), (161, 'es');
    INSERT INTO profiles (user_id, business_name, ig_username, category) VALUES
      (12, 'Posty. ', 'posty.communitymanager', 'profesionales'),
      (138, 'Posty', 'postycommunitymanager', 'otro'),
      (161, 'La Vita é Bella', 'lavitaebella.aceitedeoliva', 'otro');
  `);
  return db;
}
function addPost(db, id, uid, caption) {
  db.prepare(`INSERT INTO posts (id, user_id, caption, hashtags, scheduled_at, status, media_type, source, week_key)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id, uid, caption, '',
    '2026-12-15T00:00:00.000Z', 'scheduled', 'image', '', '2026-12-14');
  return { id, user_id: uid };
}
function row(db, id) { return db.prepare('SELECT * FROM posts WHERE id = ?').get(id); }
// Misma seleccion de puerta que scheduleLintForPost: el idioma sale del
// digest (contentLangOf) y elige captionPasses vs captionPassesEn.
function scheduleGate(db, uid, caption) {
  const dg = clientDigest.getDigest(db, uid);
  const lang = dg && (dg.post_lang === 'en' || dg.post_lang === 'es') ? dg.post_lang : 'es';
  const fn = lang === 'en' ? gen.captionPassesEn : gen.captionPasses;
  return fn(caption, { business: 'Posty', dna: dg, ig_username: 'posty.communitymanager', prevCaptions: [], lang });
}

const CAP_897 = 'Te comentan. Respondemos en tu tono.\nPosty deja tu Instagram listo todos los días, con tu producto real, sin que muevas un dedo.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const CAP_898 = 'They comment. We reply in your tone.\nPosty keeps your Instagram ready every day, with your real product, without you lifting a finger.\n🚀 We launch on February 1. Join the waitlist from the link.';
const CAP_899_MANO = 'Nuestro aceite nace acá: entre el mar, los olivos y la luz de Sicilia.\nPrensada en frío, baja acidez. Así llega a tu mesa.\nConocé la colección en la web — link en bio.';

check('clientDigest.setPostLang existe (la puerta de correccion)', typeof clientDigest.setPostLang === 'function');

{
  const db = freshDb();
  // Estado real de produccion: digest de la 12 cruzado a 'en'.
  clientDigest.saveDigest(db, 12, { business: 'Posty', post_lang: 'en', post_lang_source: 'trial' });
  clientDigest.saveDigest(db, 138, { business: 'Posty', post_lang: 'en' });
  clientDigest.saveDigest(db, 161, { business: 'La Vita é Bella', post_lang: 'es' });

  // Antes de corregir: 897 retenido en AMBAS puertas (schedule y publish).
  const g0 = scheduleGate(db, 12, CAP_897);
  check('897 antes: puerta schedule lo retiene (spanish leak)', g0 && !g0.ok, JSON.stringify(g0));
  const p0 = captionGateBeforePublish(db, addPost(db, 897, 12, CAP_897));
  check('897 antes: puerta publish lo retiene', p0 && p0.blocked === 'caption_gate' && row(db, 897).needs_review === 1);

  // Correccion admin 12 -> es.
  const r = typeof clientDigest.setPostLang === 'function' ? clientDigest.setPostLang(db, 12, 'es') : null;
  check('setPostLang 12->es devuelve anterior en / nuevo es', r && r.anterior === 'en' && r.nuevo === 'es', JSON.stringify(r));
  const dg = clientDigest.getStoredDigest(db, 12);
  check('digest persistido: post_lang es + fuente admin-correccion',
    dg && dg.post_lang === 'es' && dg.post_lang_source === 'admin-correccion', JSON.stringify(dg && dg.post_lang));
  check('el resto del digest sobrevive a la correccion', dg && dg.business === 'Posty');

  // Despues: el MISMO caption pasa en ambas puertas (paridad).
  const g1 = scheduleGate(db, 12, CAP_897);
  check('897 despues: puerta schedule lo deja pasar', g1 && g1.ok, JSON.stringify(g1));
  db.prepare("UPDATE posts SET status='scheduled', scheduled_at='2026-12-15T00:00:00.000Z', needs_review=0, error='' WHERE id=897").run();
  const p1 = captionGateBeforePublish(db, { id: 897, user_id: 12 });
  check('897 despues: puerta publish lo deja pasar', p1 === null && row(db, 897).status === 'scheduled', JSON.stringify(p1));

  // La vara intacta: cuenta EN (138) con caption ES sigue retenida.
  const gEn = scheduleGate(db, 138, CAP_897);
  check('138 EN con caption ES: sigue retenido (leak intacto)', gEn && !gEn.ok, JSON.stringify(gEn));
  const pEn = captionGateBeforePublish(db, addPost(db, 900, 138, CAP_897));
  check('138 EN con caption ES: publish lo retiene', pEn && pEn.blocked === 'caption_gate');
  // Y su par EN correcto pasa.
  check('898 EN correcto pasa schedule', scheduleGate(db, 138, CAP_898).ok === true);
  check('898 EN correcto pasa publish', captionGateBeforePublish(db, addPost(db, 898, 138, CAP_898)) === null);

  // 161 ya estaba bien en es: su caption a mano de hoy pasa la puerta.
  check('899 caption a mano (161 es) pasa schedule', scheduleGate(db, 161, CAP_899_MANO).ok === true,
    JSON.stringify(scheduleGate(db, 161, CAP_899_MANO)));
  check('899 caption a mano (161 es) pasa publish',
    captionGateBeforePublish(db, addPost(db, 899, 161, CAP_899_MANO)) === null);

  // Validacion dura.
  check('lang invalido rechazado (fr)', typeof clientDigest.setPostLang === 'function' && clientDigest.setPostLang(db, 12, 'fr') === null);
  check('lang invalido no pisa el dato', clientDigest.getStoredDigest(db, 12).post_lang === 'es');
}

// Pines de la ruta admin y del blindaje en server.js.
{
  const src = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  check('ruta POST content-lang con requireAdminToken',
    src.includes("app.post('/api/admin/client/:id/content-lang', requireAdminToken"));
  check('ruta GET content-lang con requireAdminToken (verificar sin tocar)',
    src.includes("app.get('/api/admin/client/:id/content-lang', requireAdminToken"));
  check('la ruta valida es/en y user existente',
    src.includes("lang debe ser 'es' o 'en'") && src.includes('content_lang_corregido'));
  check('applyTrialLang no re-siembra sobre correccion admin',
    src.includes("stored.post_lang_source !== 'admin-correccion'"));
  check('schedule admin libera needs_review solo si la puerta pasa',
    src.includes('caption_gate: captionGate, liberado, held:'));
  check('BUILD v1556', src.includes("const BUILD_ID = '20261105-v1556';"));
  const app = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  check('PZ_BUILD en paridad v1556', app.includes("const PZ_BUILD = '20261105-v1556';"));
}

console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
