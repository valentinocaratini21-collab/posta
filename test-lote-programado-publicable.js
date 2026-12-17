'use strict';
/* Caso Marian Heredia (user 165, 2026-12-16): conectó 10:35 ART,
 * quedó ig_connected=false con username retenido sin telemetría,
 * posteo confirmado «programado 19:00», falló 19:15 en silencio;
 * story 914 «published» sin permalink celebró en falso. */
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const pub = require('./publicable');
let passed = 0, failed = 0;
const ok = async (name, fn) => { try { await fn(); passed++; console.log('  ✓', name); } catch (e) { failed++; console.log('  ×', name, '—', e.message); } };

function dbTmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-publicable-'));
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(dir, 't.db'));
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, lang TEXT DEFAULT 'es', timezone TEXT DEFAULT 'America/Argentina/Buenos_Aires');
    CREATE TABLE profiles (user_id INTEGER PRIMARY KEY, business_name TEXT, ig_username TEXT, ig_connected INTEGER DEFAULT 0);
    CREATE TABLE settings (user_id INTEGER PRIMARY KEY, ig_user_id TEXT DEFAULT '', ig_access_token TEXT DEFAULT '', ig_token_warning INTEGER DEFAULT 0, demo_mode INTEGER DEFAULT 0);
    CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER, status TEXT, media_type TEXT DEFAULT 'image', caption TEXT DEFAULT '', scheduled_at TEXT, published_at TEXT, needs_review INTEGER DEFAULT 0, approval TEXT DEFAULT 'pending', error TEXT DEFAULT '', ig_permalink TEXT DEFAULT '');
    CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, session_id TEXT, name TEXT, props TEXT, created_at TEXT DEFAULT (datetime('now')));
  `);
  return db;
}
const hoy19 = () => { const d = new Date(); d.setUTCHours(22, 0, 0, 0); return d.toISOString(); };

(async () => {
  const db = dbTmp();
  // Marian: username retenido, ig_connected=0, sin credenciales
  db.prepare(`INSERT INTO users (id,email) VALUES (165,'m@x.com')`).run();
  db.prepare(`INSERT INTO profiles VALUES (165,'Mentora y PM','yosoymarianheredia',0)`).run();
  db.prepare(`INSERT INTO settings (user_id) VALUES (165)`).run();
  db.prepare(`INSERT INTO posts (id,user_id,status,scheduled_at) VALUES (919,165,'scheduled',?)`).run(hoy19());
  const post = db.prepare('SELECT * FROM posts WHERE id=919').get();

  await ok('Marian: programado sin conexión NO es publicable (pata conexión)', () => {
    const est = pub.estadoPublicable(db, post);
    assert.strictEqual(est.publicable, false);
    assert.deepStrictEqual(est.faltan, ['conexion']);
  });
  await ok('barrido avisa ANTES de la hora (cliente+operador), 1 vez/día', async () => {
    let pushes = 0, ops = 0;
    const opts = { sendPush: async () => { pushes++; return { ok: true }; }, hookOperador: async () => { ops++; } };
    const r1 = await pub.barridoConexion(db, opts);
    assert.strictEqual(r1.avisados, 1); assert.strictEqual(pushes, 1); assert.strictEqual(ops, 1);
    const r2 = await pub.barridoConexion(db, opts);
    assert.strictEqual(r2.avisados, 0); assert.strictEqual(pushes, 1);
  });
  await ok('desconexión deja telemetría con origen + alerta posteo de hoy', async () => {
    const r = await pub.registrarDesconexion(db, 165, 'manual_ajustes',
      { sendPush: async () => ({ ok: true }), hookOperador: async () => {} });
    const ev = db.prepare(`SELECT props FROM events WHERE name='ig_disconnected'`).get();
    assert.ok(ev && JSON.parse(ev.props).origen === 'manual_ajustes');
    assert.strictEqual(r.posteos_hoy, 1);
  });
  await ok('story 914 sin permalink ni media id: NO se celebra', () => {
    assert.strictEqual(pub.celebracionPermitida({ demo: false, permalink: '', mediaId: '' }, { media_type: 'story' }), false);
    assert.strictEqual(pub.celebracionPermitida({ demo: false, permalink: '', mediaId: '123' }, { media_type: 'story' }), true);
    assert.strictEqual(pub.celebracionPermitida({ demo: false, permalink: 'https://www.instagram.com/p/ABC/' }, { media_type: 'image' }), true);
    assert.strictEqual(pub.celebracionPermitida({ demo: false, permalink: '' }, { media_type: 'image' }), false);
  });
  await ok('al reconectar, el posteo del día retenido sale solo', async () => {
    db.prepare(`UPDATE settings SET ig_user_id='1', ig_access_token='tok' WHERE user_id=165`).run();
    db.prepare(`UPDATE profiles SET ig_connected=1 WHERE user_id=165`).run();
    db.prepare(`UPDATE posts SET scheduled_at=? WHERE id=919`).run(new Date(Date.now() - 60000).toISOString());
    let publicados = 0;
    const r = await pub.republicarAlConectar(db, 165, async () => { publicados++; return { ok: true }; });
    assert.strictEqual(r.republicados, 1); assert.strictEqual(publicados, 1);
    const est = pub.estadoPublicable(db, db.prepare('SELECT * FROM posts WHERE id=919').get());
    assert.strictEqual(est.publicable, true);
  });
  await ok('gate retenido y zona inválida también bajan patas', () => {
    db.prepare(`UPDATE posts SET needs_review=1 WHERE id=919`).run();
    db.prepare(`UPDATE users SET timezone='Marte/Olimpo' WHERE id=165`).run();
    const est = pub.estadoPublicable(db, post);
    assert.ok(est.faltan.includes('gate') && est.faltan.includes('horario'));
  });
  console.log(`\n${passed}/${passed + failed}`);
  process.exit(failed ? 1 : 0);
})();
