// test-lote-inicio-espacio.js — LOTE INICIO-ESPACIO-ARRIBA
// (reporte del dueño 28/11 15:33 con captura: «Hay mucho espacio
// arriba de la pantalla que no estamos utilizando» — sobre el
// encabezado de Inicio cuelga una banda vacía del degradé y la
// píldora «Sale hoy · 19:00» cae bajo el pliegue: Inicio tiene que
// entrar en una pantalla).
//
// CAUSA RAÍZ (probada en render real, harness de esta suite):
// .pz-shell-head es position:fixed en toda la cáscara y las cáscaras
// (.bb-app/.app-shell) le devuelven su alto al flujo con
// padding-top: calc(64px + env(safe-area-inset-top)) (styles.css,
// regla de la cabecera fija). El lote INICIO-ENTERO (23/11) pasó el
// encabezado a position:relative SOLO en Inicio
// (.bb-app.bb-glass-inicio .pz-shell-head) para que se vaya con el
// scroll — pero nadie sacó la compensación: en Inicio el flujo suma
// el padding (64px + safe-area, vacío) Y el encabezado en línea, y
// el safe-area se cuenta dos veces (padding de la cáscara + padding
// propio del encabezado). En las demás vistas el encabezado fijo
// ocupa exactamente ese padding: no sobra nada (verificado en
// Subir, caso D).
//
// EL LOTE: una sola regla — .bb-app.bb-glass-inicio{padding-top:0}.
// El encabezado en línea arranca arriba de todo y su propio
// padding-top (3px/8px + env(safe-area-inset-top)) es el único
// resguardo de safe-area: nunca bajo la isla. Nada más se toca.
//
// CONTROL: sobre la base prístina v1401 los casos [FIX] de
// navegador fallan (encabezado top=64, padding 64px); D pasa en
// ambas (es el comportamiento que no debe romperse).
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-inicio-espacio.js
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35537;
const ADMIN_TOKEN = 'lote-inicio-espacio-token';
const TZ = 'America/New_York';
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0, fail = 0;
const fails = [];
function t(cond, name, extra) {
  if (cond) { pass++; console.log('ok  -', name); }
  else { fail++; fails.push(name); console.log('MAL -', name, extra !== undefined ? ':: ' + String(extra).slice(0, 300) : ''); }
}
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\n)\s*\/\/.*$/gm, '$1');
function zonedWallToUtc(ymd, hhmm, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(guess));
    const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour === '24' ? 0 : p.hour), Number(p.minute));
    const diff = Date.UTC(y, m - 1, d, hh, mm) - asUtc;
    if (!diff) break;
    guess += diff;
  }
  return new Date(guess).toISOString();
}
function ymdInTz(instant, tz) { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant); }
function shiftYmd(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }
function mondayOf(ymd) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); const dow = (dt.getUTCDay() + 6) % 7; dt.setUTCDate(dt.getUTCDate() - dow); return dt.toISOString().slice(0, 10); }

// ---------- Estático ----------
console.log('== 1. Estático ==');
const css = fs.readFileSync(path.join(ROOT, 'public/styles.css'), 'utf8');
const cssCode = stripComments(css);
const appSrc = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const idxEs = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
const idxEn = fs.readFileSync(path.join(ROOT, 'public/en/index.html'), 'utf8');
{
  const buildSrv = (srvSrc.match(/const BUILD_ID = '([^']+)'/) || [])[1] || '';
  const buildApp = (appSrc.match(/const PZ_BUILD = '([^']+)'/) || [])[1] || '';
  t(!!buildSrv && buildSrv === buildApp, '1a paridad de sellos BUILD_ID == PZ_BUILD', buildSrv + ' vs ' + buildApp);
  t(/\.bb-app\.bb-glass-inicio\{padding-top:0\}/.test(cssCode), '1b [FIX] la regla del lote existe: .bb-app.bb-glass-inicio{padding-top:0}');
  t(cssCode.includes('.bb-app,.app-shell{padding-top:calc(64px + env(safe-area-inset-top))}'),
    '1c la compensación de la cabecera fija sigue intacta para las demás vistas');
  t(cssCode.includes('.bb-app.bb-glass-inicio .pz-shell-head{position:relative'),
    '1d el encabezado de Inicio sigue en línea (se va con el scroll, INICIO-ENTERO intacto)');
  // (CORRECCIÓN v1431) La derivación vieja esperaba styles?v=
  // 2026<BUILD actual>: eso solo vale para el lote que TOCA
  // styles.css — los lotes que no lo tocan conservan el sello del
  // último lote de estilos (v1430 ya lo dejaba en 20261410 y este
  // chequeo ya fallaba ahí). La invariante de la casa es otra: el
  // MISMO styles?v= en AMBOS index.
  const stampEs = (idxEs.match(/styles\.css\?v=(\d+)/) || [])[1] || '';
  const stampEn = (idxEn.match(/styles\.css\?v=(\d+)/) || [])[1] || '';
  t(!!stampEs && stampEs === stampEn,
    '1e styles?v= idéntico en AMBOS index (ES y EN)', stampEs + ' vs ' + stampEn);
}

(async () => {
  let pw = null;
  for (const cand of [path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core'), '/tmp/pw-boot/node_modules/playwright-core']) {
    try { pw = require(cand); break; } catch (e) {}
  }
  t(!!pw, 'C0 playwright-core disponible');
  if (!pw) { console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`); process.exit(1); }
  let exe = null;
  try {
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      for (const sub of ['chrome-linux', 'chrome-linux64']) {
        const p = path.join(basePw, dir, sub, 'chrome');
        if (dir.startsWith('chromium') && fs.existsSync(p)) { exe = p; break; }
      }
      if (exe) break;
    }
  } catch (e) {}
  t(!!exe, 'C0b chromium disponible', exe || 'sin exe');
  if (!exe) { console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`); process.exit(1); }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-inicio-espacio-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, ADMIN_TOKEN, NODE_PATH: NM };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr.on('data', (d) => { process.stderr.write('[srv] ' + d); });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise(r => setTimeout(r, 800)); try { child.kill('SIGKILL'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise(r => setTimeout(r, 500)); }
    t(up, 'B0 el servidor levanta');
    if (!up) throw new Error('sin boot');

    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    const email = 'inicio-espacio@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    t(!!cvalue, 'B1 registro con sesión', String(reg.status));

    const imgCand = ['/ai-avatar.png', '/hero-post.png', '/posty-splash-cara.webp', '/icon-512.png'];
    const img = imgCand.find(c => fs.existsSync(path.join(ROOT, 'public', c.slice(1)))) || '/icon-192.png';
    {
      const db = new DatabaseSync(dbPath);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      const uid = Number(u.id);
      db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
      db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ);
      const dg = { productos: [{ nombre: 'Zapatillas Volt', precio: '$65.000' }], servicios: [], promos: [], protagonista: 'Zapatillas Volt', temas_feed: [], negocio: 'Volt Store', rubro: 'indumentaria' };
      db.prepare('INSERT INTO client_digest (user_id, digest_json) VALUES (?, ?)').run(uid, JSON.stringify(dg));
      const hoy = ymdInTz(new Date(), TZ);
      const lun = mondayOf(hoy);
      const ins = db.prepare("INSERT INTO posts (user_id, image_path, caption, status, media_type, scheduled_at) VALUES (?,?,?,?,?,?)");
      for (let i = 0; i < 5; i++) { const d = shiftYmd(lun, i); if (d >= hoy) break; ins.run(uid, img, 'Pieza de la semana — Volt Store', 'published', 'image', zonedWallToUtc(d, '19:00', TZ)); }
      ins.run(uid, img, 'Tu día con Posty se ve así — la Volt, la chunky de todos los días', 'scheduled', 'image', zonedWallToUtc(hoy, '19:00', TZ));
      db.close();
    }

    const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
    async function medir(hash) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
      await ctx.addCookies([{ name: cname, value: cvalue, url: BASE }]);
      const page = await ctx.newPage();
      await page.goto(BASE + '/#' + hash, { waitUntil: 'load' });
      await page.waitForSelector('.pz-shell-head', { timeout: 20000 }).catch(() => {});
      if (hash.includes('inicio')) {
        // la tarjeta del día llega tras profile/live-grid: esperar de
        // verdad. (RE-PIN INICIO-FEED-PRIMERO v1423: el héroe
        // .pz-hoy-hoy ya no vive en el Inicio; la primera tarjeta del
        // Inicio es el detalle del día de la tira.)
        for (let i = 0; i < 40; i++) {
          const hay = await page.evaluate(() => !!document.querySelector('.pz-hoy-tira-detalle'));
          if (hay) break;
          await page.waitForTimeout(500);
        }
        try {
          const despues = page.getByText('Lo hago después', { exact: false }).first();
          if (await despues.isVisible({ timeout: 800 })) { await despues.click(); await page.waitForTimeout(500); }
        } catch (e) {}
      }
      await page.waitForTimeout(2500);
      const m = await page.evaluate(() => {
        const app = document.querySelector('.bb-app');
        const head = document.querySelector('.pz-shell-head');
        const tira = document.querySelector('#inicioView .pz-semana-mini');
        const hero = document.querySelector('.pz-hoy-hoy');
        const detalle = document.querySelector('#inicioView .pz-hoy-tira-detalle');
        return {
          clase: app ? app.className : '',
          padTop: app ? getComputedStyle(app).paddingTop : null,
          headPos: head ? getComputedStyle(head).position : null,
          headTop: head ? Math.round(head.getBoundingClientRect().top) : null,
          tiraTop: tira ? Math.round(tira.getBoundingClientRect().top) : null,
          heroTop: hero ? Math.round(hero.getBoundingClientRect().top) : null,
          detalleTop: detalle ? Math.round(detalle.getBoundingClientRect().top) : null,
          scrollH: document.documentElement.scrollHeight,
        };
      });
      await ctx.close();
      return m;
    }

    console.log('== Navegador: Inicio (390×844, safe-area=0 en Chromium) ==');
    const ini = await medir('/app/inicio');
    t(/bb-glass-inicio/.test(ini.clase), 'A0 la cáscara es bb-glass-inicio', ini.clase);
    t(ini.padTop === '0px', 'A1 [FIX] .bb-app en Inicio ya no compensa la cabecera fija (padding-top 0)', ini.padTop);
    t(ini.headPos === 'relative' && ini.headTop === 0, 'A2 [FIX] el encabezado arranca en el borde superior (top 0, en línea)', JSON.stringify(ini));
    // (ACTUALIZACIÓN DE VERDAD · LOTE POSTEO-DEL-DIA-ARRIBA ·
    // v1431 · 29/11 21:32) El bloque del posteo del día abre el
    // Inicio: lo primero bajo el encabezado es el héroe, y la tira
    // de la semana baja debajo de él. A3/A4 miden esa composición:
    // sin banda muerta arriba (el bloque arranca pegado al
    // encabezado) y la tira después del bloque.
    t(ini.heroTop !== null && ini.heroTop <= 100 && ini.tiraTop !== null && ini.tiraTop > ini.heroTop, 'A3 [v1431] el bloque del día sube al alto del encabezado y la tira de la semana queda debajo de él', 'heroTop=' + ini.heroTop + ' tiraTop=' + ini.tiraTop);
    // (RE-PIN INICIO-FEED-PRIMERO v1423 → ACTUALIZACIÓN DE VERDAD
    // INICIO-COMPLETO-OTRA-VEZ v1427 → ACTUALIZACIÓN DE VERDAD
    // INICIO-SIN-TARJETA-DIA v1429 → ACTUALIZACIÓN DE VERDAD
    // POSTEO-DEL-DIA-ARRIBA v1431) A4 medía el alto del héroe
    // «EL POSTEO DE HOY». v1423 lo había sacado del Inicio; la orden
    // del dueño del 29/11 16:45 lo trajo de vuelta como bloque DEBAJO
    // del feed; su orden del 29/11 17:39 lo volvió a sacar; su
    // corrección del 29/11 21:32 lo pone ARRIBA DE TODO («si el feed
    // tiene muchos posteos, no llegas a verlo»). La verdad vigente:
    // el héroe ABRE el Inicio y la tarjeta del día de la tira vive
    // debajo de él, sin banda muerta nueva entre las piezas.
    t(ini.heroTop !== null && ini.detalleTop !== null && ini.detalleTop > ini.heroTop, 'A4a [POSTEO-DEL-DIA-ARRIBA] el héroe está en el Inicio, primero; la tarjeta del día (tira) vive debajo de él', 'heroTop=' + ini.heroTop + ' detalleTop=' + ini.detalleTop);
    t(ini.heroTop !== null && ini.heroTop <= 100, 'A4b [FIX] la primera pieza del Inicio (el bloque del día) arranca arriba, sin banda muerta', 'heroTop=' + ini.heroTop);

    console.log('== Navegador: Subir (la cabecera fija NO se toca) ==');
    const sub = await medir('/app/subir');
    t(/bb-glass-pantallas/.test(sub.clase) && !/bb-glass-inicio/.test(sub.clase), 'D0 Subir usa la cáscara común', sub.clase);
    t(sub.padTop === '64px', 'D1 en Subir la compensación sigue (64px con safe-area=0)', sub.padTop);
    t(sub.headPos === 'fixed' && sub.headTop === 0, 'D2 en Subir el encabezado sigue fijo arriba', JSON.stringify(sub));

    await browser.close();
  } catch (e) {
    t(false, 'EXCEPCION ' + (e && e.message || e));
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`);
  if (fails.length) console.log('Fallan:', fails.join(' · '));
  process.exit(fail ? 1 : 0);
})();
