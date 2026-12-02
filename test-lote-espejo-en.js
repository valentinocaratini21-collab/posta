// test-lote-espejo-en.js — LOTE ESPEJO-EN-SIN-FUGAS (v1499, 2026-12-02):
// la cuenta EN (@postycommunitymanager) veía Ajustes → Conexiones casi entero
// en español y la Carta del domingo se componía en español para cuentas EN.
// Causas raíz que esta suite vigila:
//  1) chunk-ajustes.js: secciones enteras de ajustesView()/bindSettings()
//     nunca consultaban el idioma (ajEn/ajEnTop/enB) — texto ES hardcodeado.
//  2) server.js buildAccountAnalysis: el ctx NO llevaba lang (aunque
//     analysis-engine es bilingüe y server tiene langOfUser) → toda carta
//     salía en español. Arreglo: ctx.lang + auto-arreglo en GET /api/analysis
//     (una carta guardada en el idioma equivocado se reconstruye una vez).
//  3) chunk-creator.js: el Creador entero sin una sola referencia de idioma.
//  4) analysis-engine profileKit: la bio mostraba el id interno del rubro
//     ('otro', 'gastronomia') crudo; en EN va su etiqueta.
// En la BASE (v1492) esta suite FALLA en las secciones 1–4 y en la carta EN
// servida; en el release pasa entera. Uso: node test-lote-espejo-en.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0; const fails = [];
const ok = (cond, label) => { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; fails.push(label); console.log('  ✗ FALLO: ' + label); } };
const R = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');
const srv = R('server.js'), app = R('public/app.js'), aj = R('public/chunk-ajustes.js'),
  cr = R('public/chunk-creator.js'), eng = R('analysis-engine.js'), idx = R('public/index.html');

/* ---------- 1. Fuente: la carta nace en el idioma de la cuenta ---------- */
console.log('— 1. server.js / analysis-engine: idioma de la carta —');
ok(/buildAccountAnalysis[\s\S]{0,200}?lang: langOfUser\(uid\)/.test(srv) || srv.includes('lang: langOfUser(uid)'),
  'buildAccountAnalysis pasa lang: langOfUser(uid) en el ctx');
ok(srv.includes("(latest.lang === 'en') !== (langOfUser(uid) === 'en')"),
  'GET /api/analysis auto-arregla una carta guardada en el idioma equivocado');
ok(eng.includes("gastronomia: 'Food & drink'") && eng.includes("otro: 'Other'"),
  'profileKit traduce el id de rubro en la bio para cuentas EN');

/* ---------- 2. Fuente: Ajustes consulta el idioma ---------- */
console.log('— 2. chunk-ajustes.js: Conexiones y el resto salen del mecanismo —');
for (const t of ['Your Instagram is ready when:', 'Live Mode', 'Switch to Live', 'Not connected', 'Connect Instagram',
  'Professional account', 'Settings', 'Notifications', 'Sunday letter', 'Current plan', 'Loading…'])
  ok(aj.includes(t), 'ajustes EN: «' + t + '»');
ok(!aj.includes('<h1>Ajustes</h1>'), 'el h1 ya no es «Ajustes» hardcodeado');
ok(aj.includes("ajEn?'Live mode':'Modo Real'") || aj.includes('ajEnTop'), 'el bloque Instagram pasa por la guarda de idioma');

/* ---------- 3. Fuente: el Creador consulta el idioma ---------- */
console.log('— 3. chunk-creator.js: Creador bilingüe vía gzT —');
for (const t of ['Build my post', 'Create post', 'Your 6 designs', "This week's new arrivals", 'Schedule designs', 'Post for my business'])
  ok(cr.includes(t), 'creador EN: «' + t + '»');
ok((cr.match(/gzT\(/g) || []).length >= 60, 'el Creador usa gzT en todo el flujo (' + (cr.match(/gzT\(/g) || []).length + ' usos)');

/* ---------- 4. Fuente: app.js superficies del cliente ---------- */
console.log('— 4. app.js: drawer, checklist, hogar, bandeja, voz —');
for (const t of ['Log out', 'Upload', 'Your first steps', 'Record voice note', 'waiting for your OK', 'Your numbers'])
  ok(app.includes(t), 'app EN: «' + t + '»');

/* ---------- 5. Sellos ---------- */
console.log('— 5. sellos del lote —');
ok(srv.includes("BUILD_ID = '20261105-v1499'"), 'BUILD_ID v1494');
ok(app.includes('20261105-v1499'), 'PZ_BUILD v1494 (paridad)');
ok(idx.includes('app.js?v=1069'), 'index sirve app.js?v=1069');

/* ---------- 6. Funciones auditadas (gate M78) ---------- */
console.log('— 6. funciones llamadas desde tarjetas/menús existen en el bundle —');
const bundleFiles = fs.readdirSync(path.join(__dirname, 'public')).filter((f) => f.endsWith('.js')).map((f) => 'public/' + f);
const bundle = bundleFiles.map(R).join('\n');
const defined = new Set();
for (const m of bundle.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)) defined.add(m[1]);
for (const m of bundle.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/g)) defined.add(m[1]);
for (const m of bundle.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)) defined.add(m[1]);
const called = new Set();
for (const m of bundle.matchAll(/onclick="([A-Za-z_$][\w$]*)\(/g)) called.add(m[1]);
for (const m of bundle.matchAll(/onclick='([A-Za-z_$][\w$]*)\(/g)) called.add(m[1]);
const missing = [...called].filter((f) => !defined.has(f) && !['return', 'if', 'for'].includes(f));
ok(missing.length === 0, 'toda función de onclick en tarjetas/menús está definida (' + called.size + ' llamadas, faltan: ' + missing.slice(0, 6).join(',') + ')');
for (const f of ['gzT', 'creatorChips', 'creatorView', 'bindCreator', 'ajustesView', 'bindSettings', 'tcLang', 'terminosView'])
  ok(defined.has(f), 'definida en el bundle: ' + f);

/* ---------- 7. Servido: boot + carta EN real + auto-arreglo ---------- */
const PORT = 36131;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'espejo-en-suite-'));
function req(method, p, body, cookie) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', ...(cookie ? { Cookie: cookie } : {}) } },
      (res) => { let d = ''; res.on('data', (c) => d += c); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: d })); });
    r.on('error', reject); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function main() {
  console.log('— 7. servido (boot ' + PORT + ') —');
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ADMIN_TOKEN: 'test-admin', SESSION_SECRET: 'test-secret', NODE_PATH: path.join(process.env.HOME, 'workspace', 'posta', 'node_modules') };
  const child = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: 'ignore' });
  try {
    let up = false;
    for (let i = 0; i < 40 && !up; i++) { try { const v = await req('GET', '/api/version'); up = v.status === 200; } catch (e) { await sleep(500); } }
    ok(up, 'el servidor del release levanta');
    const v = JSON.parse((await req('GET', '/api/version')).body);
    ok(v.build === '20261105-v1499', '/api/version sirve el build v1494');

    // Seed: cliente EN conectado + cliente ES conectado (mismo patrón del censo).
    const seedFile = path.join(DATA, 'seed.js');
    fs.writeFileSync(seedFile, `
      const path = require('path');
      const bcrypt = require(path.join(process.env.HOME, 'workspace', 'posta', 'node_modules', 'bcryptjs'));
      const mod = require(${JSON.stringify(path.join(__dirname, 'db.js'))});
      const db = mod.db || mod;
      const hash = bcrypt.hashSync('clave-prueba-1', 10);
      const ins = (id, email, lang) => db.prepare("INSERT INTO users (id, email, password_hash, plan, plan_status, lang, email_verified, business_country) VALUES (?, ?, ?, 'posty', 'trial', ?, 1, 'US')").run(id, email, hash, lang);
      ins(5002, 'clienten2@t.dev', 'en'); ins(5003, 'clientes@t.dev', 'es');
      const prof = (id, name, igu, conn) => db.prepare("INSERT INTO profiles (user_id, business_name, ig_username, ig_connected) VALUES (?, ?, ?, ?)").run(id, name, igu, conn);
      prof(5002, 'Bloom Cafe', 'bloomcafe', 1); prof(5003, 'Cafe Sol', 'cafesol', 1);
      const st = (id) => db.prepare("INSERT INTO settings (user_id, demo_mode) VALUES (?, 0)").run(id);
      st(5002); st(5003);
      console.log('seed ok');`);
    const seed = spawnSync(process.execPath, [seedFile], { env, encoding: 'utf8' });
    ok(seed.status === 0 && /seed ok/.test(seed.stdout || ''), 'seed de cuentas EN/ES');

    const login = async (email) => {
      const r = await req('POST', '/api/auth/login', { email, password: 'clave-prueba-1' });
      const ck = (r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
      return ck;
    };
    const ckEn = await login('clienten2@t.dev');
    ok(!!ckEn, 'login de la cuenta EN');
    const aEn = JSON.parse((await req('GET', '/api/analysis', null, ckEn)).body);
    ok(aEn.analysis && aEn.analysis.lang === 'en', 'la carta de la cuenta EN nace con lang=en');
    const festejo = aEn.analysis && aEn.analysis.letter && aEn.analysis.letter.festejo || '';
    ok(/celebrate/i.test(festejo), 'el festejo de la carta EN está en inglés');
    ok(!JSON.stringify(aEn.analysis).includes('Primero festej'), 'sin fuga «Primero festej…» en el payload EN');
    const bio = (aEn.analysis && aEn.analysis.profile_kit && aEn.analysis.profile_kit.bio) || '';
    ok(!/✨\s*otro\b/.test(bio), 'la bio EN no muestra el id «otro» crudo');

    // Auto-arreglo: la carta guardada se marca lang=es a mano → el GET la reconstruye en EN.
    const dbf = new DatabaseSync(path.join(DATA, 'posta.db'));
    const row = dbf.prepare('SELECT id, payload FROM account_analysis WHERE user_id = 5002 ORDER BY id DESC LIMIT 1').get();
    ok(!!row, 'hay carta guardada para la cuenta EN');
    if (row) {
      const tampered = String(row.payload).replace('"lang":"en"', '"lang":"es"');
      dbf.prepare('UPDATE account_analysis SET payload = ? WHERE id = ?').run(tampered, row.id);
      const aEn2 = JSON.parse((await req('GET', '/api/analysis', null, ckEn)).body);
      ok(aEn2.analysis && aEn2.analysis.lang === 'en', 'carta guardada en ES → el GET la sirve reconstruida en EN');
    }
    dbf.close();

    const ckEs = await login('clientes@t.dev');
    const aEs = JSON.parse((await req('GET', '/api/analysis', null, ckEs)).body);
    ok(aEs.analysis && aEs.analysis.lang === 'es', 'la cuenta ES sigue recibiendo su carta en español (ES intacto)');

    const ajSrv = await req('GET', '/chunk-ajustes.js');
    ok(ajSrv.body.includes('Your Instagram is ready when:'), 'el chunk de Ajustes SERVIDO trae Conexiones en inglés');
    const crSrv = await req('GET', '/chunk-creator.js');
    ok(crSrv.body.includes('Build my post'), 'el chunk del Creador SERVIDO trae el flujo en inglés');
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\nESPEJO-EN-SIN-FUGAS: ' + pass + ' ok · ' + fail + ' fallos' + (fails.length ? ' → ' + fails.join(' | ') : ''));
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
