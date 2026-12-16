'use strict';
/* test-lote-juli-v1558.js — Juli 2026-12-16.
 * PUERTA M371: FUNDAMENTO-NACIMIENTO (fixtures 161 fundamento+tz,
 * 162/163 0 posteos, 165 primer posteo a los 52 min, churn 15) +
 * pasajero QA-NOCTURNA-CTA-EN (2 hrefs) + PRECIO-FUNDADOR-SIN-MONTO
 * (id real 907 vs espejo EN 908). */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fn = require('./fundamento-nacimiento');
const gen = require('./generator');
const LA = require('./launch-analytics');

let passed = 0, failed = 0;
const ok = (name, fn2) => { try { const r = fn2(); if (r && r.then) return r.then(() => { passed++; console.log('  ✓', name); }).catch((e) => { failed++; console.log('  ×', name, '—', e.message); }); passed++; console.log('  ✓', name); } catch (e) { failed++; console.log('  ×', name, '—', e.message); } };

function dbTmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-juli-v1558-'));
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(dir, 't.db'));
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, lang TEXT DEFAULT 'es', plan_status TEXT DEFAULT 'trial', created_at TEXT, is_guest INTEGER DEFAULT 0, trial_started_at INTEGER DEFAULT 0, trial_ends_at INTEGER, trial_extended_until INTEGER, hold INTEGER DEFAULT 0);
    CREATE TABLE profiles (user_id INTEGER PRIMARY KEY, business_name TEXT DEFAULT '', category TEXT DEFAULT 'otro', description TEXT DEFAULT '', goal TEXT DEFAULT '', monthly_goal TEXT DEFAULT '', ig_username TEXT DEFAULT '', ig_connected INTEGER DEFAULT 0);
    CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER, status TEXT, media_type TEXT DEFAULT 'image', caption TEXT DEFAULT '', scheduled_at TEXT, published_at TEXT);
    CREATE TABLE nudges (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, kind TEXT, sent_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE login_spaces (login_user_id INTEGER, space_user_id INTEGER, kind TEXT DEFAULT 'negocio', created_at TEXT);
    CREATE TABLE business_dna (user_id INTEGER PRIMARY KEY, dna_json TEXT);
  `);
  return db;
}
const hace = (ms) => new Date(Date.now() - ms).toISOString().replace('T', ' ').slice(0, 19);
const H = 3600 * 1000;

(async () => {
  console.log('== FUNDAMENTO VACÍO (fixture 161/162/163) ==');
  await ok('161: otro + description/goal vacíos + sin producto = vacío', () => {
    assert.strictEqual(fn.fundamentoVacioDe({ profile: { category: 'otro', description: '', goal: '' }, dna: {}, digest: null }), true);
  });
  await ok('control: producto en digest salva aunque category=otro', () => {
    assert.strictEqual(fn.fundamentoVacioDe({ profile: { category: 'otro', description: '', goal: '' }, dna: {}, digest: { producto_estrella: 'aceite de oliva extra virgen' } }), false);
  });
  await ok('control: descripción real salva', () => {
    assert.strictEqual(fn.fundamentoVacioDe({ profile: { category: 'otro', description: 'Aceites de oliva sicilianos en Núñez', goal: '' }, dna: {}, digest: null }), false);
  });
  await ok('control: rubro real + objetivo salva sin descripción', () => {
    assert.strictEqual(fn.fundamentoVacioDe({ profile: { category: 'gastronomia', description: '', goal: 'vender' }, dna: {}, digest: null }), false);
  });

  console.log('== FRENO PRIMER POSTEO ==');
  await ok('165: a los 52 min del alta frena por 1 h', () => {
    const f = fn.frenoPrimerPosteo({ createdAtMs: Date.now() - 52 * 60 * 1000, nowMs: Date.now(), publicados: 0, fundamentoVacio: false });
    assert.strictEqual(f.codigo, 'primer_posteo_1h');
  });
  await ok('162: pasadas 48 h con fundamento vacío frena por fundamento', () => {
    const f = fn.frenoPrimerPosteo({ createdAtMs: Date.now() - 72 * H, nowMs: Date.now(), publicados: 0, fundamentoVacio: true });
    assert.strictEqual(f.codigo, 'fundamento_vacio');
  });
  await ok('control: >1 h y fundamento cargado pasa', () => {
    assert.strictEqual(fn.frenoPrimerPosteo({ createdAtMs: Date.now() - 2 * H, nowMs: Date.now(), publicados: 0, fundamentoVacio: false }), null);
  });
  await ok('161 con publicados encima no se frena (se completa el dato)', () => {
    assert.strictEqual(fn.frenoPrimerPosteo({ createdAtMs: Date.now() - 6 * 24 * H, nowMs: Date.now(), publicados: 8, fundamentoVacio: true }), null);
  });

  console.log('== ZONA POR PAÍS + CLASE AL NACER ==');
  await ok('AR→Buenos Aires, US→New York, sin país→vacío (nunca por idioma)', () => {
    assert.strictEqual(fn.zonaDePais('AR'), 'America/Argentina/Buenos_Aires');
    assert.strictEqual(fn.zonaDePais('us'), 'America/New_York');
    assert.strictEqual(fn.zonaDePais(''), '');
  });
  await ok('clase: casa/espacio/test/real', () => {
    assert.strictEqual(fn.claseAlNacer({ igUsername: 'posty.communitymanager' }), 'casa');
    assert.strictEqual(fn.claseAlNacer({ email: 'espacio+12+negocio+x@posta.interno', isSpace: true }), 'espacio');
    assert.strictEqual(fn.claseAlNacer({ email: 'a@postatest.com' }), 'test');
    assert.strictEqual(fn.claseAlNacer({ email: 'duena@negocio.com.ar' }), 'real');
  });
  await ok('churn 15: los dominios medidos el 16/12 son test (11/15)', () => {
    for (const d of ['postahacetodo.com', 'postatest.com', 'test.com', 'posta.interno']) {
      assert.strictEqual(LA.isTestAccountUser({ email: 'x@' + d }), true, d);
    }
    assert.strictEqual(LA.isTestAccountUser({ email: 'duena@gmail.com' }), false);
  });

  console.log('== RESCATE T1-b + CONSERJE VISIBLE (162/163) ==');
  await ok('barrido: 162-like recibe 1 email, sin duplicar; interno no', async () => {
    const db = dbTmp();
    db.prepare(`INSERT INTO users (id, email, plan_status, created_at) VALUES (162, 'real@negocio.com', 'trial', ?)`).run(hace(30 * H));
    db.prepare(`INSERT INTO profiles (user_id) VALUES (162)`).run();
    db.prepare(`INSERT INTO users (id, email, plan_status, created_at) VALUES (161, 'espacio+12+x@posta.interno', 'trial', ?)`).run(hace(30 * H));
    db.prepare(`INSERT INTO profiles (user_id) VALUES (161)`).run();
    db.prepare(`INSERT INTO users (id, email, plan_status, created_at) VALUES (170, 'nueva@negocio.com', 'trial', ?)`).run(hace(30 * 60 * 1000));
    db.prepare(`INSERT INTO profiles (user_id) VALUES (170)`).run();
    const enviados = [];
    const r1 = await fn.barridoRescate(db, { send: async (r) => { enviados.push(r.id); return true; } });
    assert.deepStrictEqual(enviados, [162]);
    assert.strictEqual(r1.enviados, 1);
    const r2 = await fn.barridoRescate(db, { send: async (r) => { enviados.push(r.id); return true; } });
    assert.strictEqual(r2.candidatos, 0);
    assert.deepStrictEqual(enviados, [162]);
  });
  await ok('conserje: trial sin plan ni posteos entra como rescate visible', () => {
    const db = dbTmp();
    const vence = Date.now() + 24 * H;
    db.prepare(`INSERT INTO users (id, email, plan_status, created_at, trial_started_at, trial_ends_at) VALUES (163, 'real@negocio.com', 'trial', ?, 0, ?)`).run(hace(48 * H), vence);
    const cv = require('./conserje-vista');
    const u = db.prepare('SELECT * FROM users WHERE id = 163').get();
    const clase = cv.claseDeCuenta(db, u, Date.now());
    assert.strictEqual(clase.clase, 'prueba_pendiente');
    assert.strictEqual(clase.rescate, true);
  });

  console.log('== HEALTH_PLAY SIN PROMESA ==');
  await ok('sin generador: propuesta + executed, sin pending', async () => {
    const src = fs.readFileSync(path.join(__dirname, 'health-plays.js'), 'utf8');
    assert.ok(!src.includes("reason: 'pieza_extra_sin_generador'"), 'queda el pending viejo');
    assert.ok(src.includes("via: 'sin_generador'"));
  });

  console.log('== PRECIO-FUNDADOR-SIN-MONTO (907 vs 908) ==');
  const c907 = 'Un solo precio, precio fundador en Argentina: tu Instagram posteando todos los días, con tu producto real, sin que tengas que pensar qué subir.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
  const c907ok = 'Un solo precio: $100.000 por mes, precio fundador en Argentina. Tu Instagram posteando todos los días, con tu producto real.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
  const c908 = 'One simple price. Posty is US$199 per month, founder price: your Instagram posting every day, with your real product, without you having to think about what to post.\n🚀 We launch on February 1. Join the waitlist from the link.';
  const c908mal = 'One simple price, founder price: your Instagram posting every day, with your real product, without you having to think about what to post.\n🚀 We launch on February 1. Join the waitlist from the link.';
  await ok('907 real rechazado por precio sin monto', () => {
    const r = gen.captionPasses(c907, { business: 'Posty' });
    assert.strictEqual(r.ok, false); assert.ok(/PRECIO-FUNDADOR-SIN-MONTO/.test(r.reason), r.reason);
  });
  await ok('907 con monto pasa', () => {
    assert.strictEqual(gen.captionPasses(c907ok, { business: 'Posty' }).ok, true);
  });
  await ok('908 EN con US$199 pasa; sin monto cae', () => {
    assert.strictEqual(gen.captionPassesEn(c908, { business: 'Posty' }).ok, true);
    const r = gen.captionPassesEn(c908mal, { business: 'Posty' });
    assert.strictEqual(r.ok, false); assert.ok(/FOUNDER-PRICE-WITHOUT-AMOUNT/.test(r.reason), r.reason);
  });

  console.log('== PASAJERO QA-CTA-EN + CABLEADO ==');
  await ok('en/index sin href="/prueba" y BUILD/PZ v1558', () => {
    const en = fs.readFileSync(path.join(__dirname, 'public/en/index.html'), 'utf8');
    assert.strictEqual((en.match(/href="\/prueba"/g) || []).length, 0);
    assert.ok(fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8').includes("BUILD_ID = '20261105-v1558'"));
    assert.ok(fs.readFileSync(path.join(__dirname, 'public/app.js'), 'utf8').includes("PZ_BUILD = '20261105-v1558'"));
    const idx = fs.readFileSync(path.join(__dirname, 'public/index.html'), 'utf8');
    assert.strictEqual((idx.match(/app\.js\?v=1110/g) || []).length, 2);
  });
  await ok('puerta de nacimiento cableada en publishSinglePost + ensure + semana', () => {
    const sched = fs.readFileSync(path.join(__dirname, 'scheduler.js'), 'utf8');
    assert.ok(sched.includes('fundamento_nacimiento_freno'));
    assert.ok(sched.includes('barridoRescate'));
    const srv = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    assert.ok(!srv.includes("lang === 'en' ? 'America/New_York' : 'America/Asuncion'"), 'queda zona por idioma');
    assert.ok(srv.includes('fundamentoVacioDe'));
  });

  console.log(`\n${passed} ok · ${failed} MAL`);
  process.exit(failed ? 1 : 0);
})();
