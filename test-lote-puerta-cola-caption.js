// test-lote-puerta-cola-caption.js — LOTE PUERTA-COLA-CAPTION (M361,
// mejora continua 14/12). Toda ruta de programar/publicar (cola,
// manual, operador) consulta captionPasses antes del slot; rechazado
// no se programa/publica y queda listado por id.
// Fixtures reales: 881 (La Vita 161, salio rechazado el 11/12), 888
// (programado rechazado el 12/12, «al siguiente nivel»), 893
// (programado rechazado el 13/12, testimonio sin cita), 899
// (programado hoy 14/12, 385 caracteres, plantilla de escasez) y 897
// (casa ES, programado 15/12, «un cliente» + feature de comentarios).
// La causa raiz: scheduleLintForPost eximia al fundador y a sus
// espacios (12/138/161) y las rutas admin de programar/editar ni lo
// llamaban; publishSinglePost no re-consultaba la puerta.
'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { captionGateBeforePublish } = require('./scheduler.js');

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
    INSERT INTO users (id, lang) VALUES (161, 'es'), (12, 'es'), (138, 'en');
    INSERT INTO profiles (user_id, business_name, ig_username, category) VALUES
      (161, 'La Vita é Bella', 'lavitaebella.aceitedeoliva', 'otro'),
      (12, 'Posty. ', 'posty.communitymanager', 'profesionales'),
      (138, 'Posty', 'postycommunitymanager', 'otro');
  `);
  return db;
}
function addPost(db, id, uid, caption, opts = {}) {
  db.prepare(`INSERT INTO posts (id, user_id, caption, hashtags, scheduled_at, status, media_type, source, week_key)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id, uid, caption, opts.hashtags || '',
    '2026-12-15T00:00:00.000Z', 'scheduled', opts.media_type || 'image', opts.source || '', '2026-12-14');
  return { id, user_id: uid };
}
function row(db, id) { return db.prepare('SELECT * FROM posts WHERE id = ?').get(id); }
function eventos(db, id) {
  return db.prepare("SELECT * FROM events WHERE name = 'schedule_lint_failed'").all()
    .filter((e) => { try { return JSON.parse(e.props).post_id === id; } catch (_) { return false; } });
}

const CAP_881 = 'Esto no es un aceite más. Es Sicilia en tu mesa. 🇮🇹\n\nExtra virgen, prensado en frío, baja acidez. El que usan las cocinas que saben.\n\nYa llegó a la Argentina y vuela: pedilo hoy en tiendalavitaebella.com.ar y recibilo en tu casa, en cualquier punto del país.\n\nTu cocina lo va a notar desde la primera ensalada. 🫒';
const CAP_888_ORIG = 'Esta semana Aceite siciliano sale menos en La Vita é Bella: te contamos por qué\n\n¿Cuántas veces te pasó que el aceite no tiene ese sabor auténtico? 🇮🇹\n\nNuestros aceites de oliva Extra Virgen son de Sicilia: prensados en frío y con baja acidez. Perfectos para realzar cualquier plato y nivelar tus recetas al siguiente nivel.\n\nPedí tu bidón de 5L a solo $85.000 en tiendalavitaebella.com.ar y disfrutalo en casa. ¡No te quedes sin el sabor de Sicilia!';
const CAP_888_FINAL = 'El bidón de 5 litros, entre los olivos.\n$85.000 — a $17.000 el litro, el formato que más rinde.\nEn la web, link en bio.';
const CAP_893_ORIG = 'Lo que nos dijo una clienta después de probar Aceite siciliano en La Vita é Bella\n\n¿Cuántas veces te pasó que tenías un plato espectacular y le faltaba ese toque especial?\n\nEl aceite siciliano de La Vita é Bella es la respuesta: extra virgen, prensado en frío y baja acidez.\n\nPedilo hoy en tiendalavitaebella.com.ar y llevá Sicilia a tu mesa, sin importar dónde estés en el país.';
const CAP_893_FINAL = 'La de Taormina, la favorita de la casa.\n900 ml para cocinar todos los días y terminar cada plato como se merece.\nViene en pack de 2: $38.000 — link en bio.';
const CAP_899 = 'Quedan pocos lugares para Bidón de 5 litros en La Vita é Bella: te contamos qué incluye\n\n¿Te pasaste al aceite común y notaste el cambio? \n\nEl bidón de 5 litros a $85.000 es la opción perfecta para usar en casa. Extra virgen, prensado en frío y baja acidez, el sabor de Sicilia que no puede faltar en tu cocina. \n\nPedilo ya en tiendalavitaebella.com.ar y llevá lo mejor a tu mesa. 🇮🇹';
const CAP_897 = 'Te comentan. Respondemos. Posty contesta los comentarios de tu Instagram como lo harías vos, para que ningún cliente quede esperando.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const CAP_898 = 'They comment. We reply. Posty answers your Instagram comments the way you would, so no customer is left waiting.\n🚀 We launch on February 1. Join the waitlist from the link.';
const CAP_889 = 'El de al lado postea todos los días. Mañana posteás vos: Posty deja tu Instagram listo todos los días, con tu producto real, sin que muevas un dedo.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';

{
  const db = freshDb();
  for (const [id, cap] of [[881, CAP_881], [888, CAP_888_ORIG], [893, CAP_893_ORIG], [899, CAP_899]]) {
    const r = captionGateBeforePublish(db, addPost(db, id, 161, cap));
    const f = row(db, id);
    check(`fixture ${id} rechazada no se publica (blocked caption_gate)`, r && r.blocked === 'caption_gate', JSON.stringify(r));
    check(`fixture ${id} queda borrador + needs_review + motivo en error`,
      f.status === 'draft' && f.scheduled_at === null && f.needs_review === 1 && /^caption_gate: /.test(f.error), JSON.stringify(f));
    check(`fixture ${id} listada por id en evento schedule_lint_failed`, eventos(db, id).length === 1);
  }
  const r897 = captionGateBeforePublish(db, addPost(db, 897, 12, CAP_897));
  check('897 casa ES rechazado tambien (sin exencion fundador)', r897 && r897.blocked === 'caption_gate' && row(db, 897).needs_review === 1);
}
{
  const db = freshDb();
  check('888 final editado pasa la puerta', captionGateBeforePublish(db, addPost(db, 888, 161, CAP_888_FINAL)) === null && row(db, 888).status === 'scheduled');
  check('893 final editado pasa la puerta', captionGateBeforePublish(db, addPost(db, 893, 161, CAP_893_FINAL)) === null);
  check('889 casa ES pasa', captionGateBeforePublish(db, addPost(db, 889, 12, CAP_889)) === null);
  const r898 = captionGateBeforePublish(db, addPost(db, 898, 138, CAP_898));
  check('898 casa EN: la puerta EN tambien lo frena (feature comentarios)', r898 && r898.blocked === 'caption_gate', JSON.stringify(r898));
  check('story corta no se mide con vara de posteo',
    captionGateBeforePublish(db, addPost(db, 891, 12, 'Así se ve tu producto.', { media_type: 'story' })) === null);
  const rt = captionGateBeforePublish(db, addPost(db, 700, 161, CAP_881, { source: 'trial' }));
  check('source=trial: se registra sin retener (correctivo-1)',
    rt === null && row(db, 700).status === 'scheduled' && eventos(db, 700).length === 1);
  check('sin caption no hay puerta', captionGateBeforePublish(db, addPost(db, 701, 161, '')) === null);
}

// Pines estaticos de las rutas (server.js)
const srv = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const sch = fs.readFileSync(path.join(__dirname, 'scheduler.js'), 'utf8');
check('scheduleLint sin exencion fundador (no queda if (founder) return)',
  !srv.includes('if (founder) return { ok: true, founder: true }'));
check('admin schedule consulta la puerta y devuelve held',
  srv.includes("caption_gate: captionGate, held: !!(captionGate && !captionGate.ok && fresco.needs_review)"));
check('admin edit-caption re-consulta la puerta',
  srv.includes('Editar el caption de un programado'));
check('cargar-pieza (operador) devuelve caption_gate/held',
  srv.includes('caption_gate: captionGate, held: !!(captionGate && !captionGate.ok && post.needs_review)'));
check('publishSinglePost corre la puerta antes de publicar',
  sch.includes('const captionGate = captionGateBeforePublish(db, post);'));
check('BUILD/PZ_BUILD v1555', srv.includes("const BUILD_ID = '20261105-v1555';") &&
  fs.readFileSync(path.join(__dirname, 'public/app.js'), 'utf8').includes("const PZ_BUILD = '20261105-v1555';"));

console.log(`\n${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
