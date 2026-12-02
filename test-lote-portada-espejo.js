#!/usr/bin/env node
/* Suite LOTE PORTADA-ESPEJO: la grilla de Posty refleja la portada que
   el dueño eligió en Instagram para cada reel/video YA PUBLICADO.
   El defecto (dueño 2026-12-01 22:51): cambió la portada del reel 844
   en Instagram y la app siguió mostrando el principio del video,
   porque la celda del publicado con fila local se pintaba con el
   material local (cover_path / primer frame) y el recent de IG con el
   mismo shortcode se descarta en la composición (dedupe).
   Prueba:
   §A el sincronizador (ig-cover-sync) contra DB descartable: pareo por
      shortcode, localización solo cuando el thumbnail_url cambia,
      no-publicados intactos, fotos/carruseles fuera, fallo de
      localización no toca la fila, lectura vacía no borra nada.
   §B hfCoverState REAL de public/app.js: publicado con portada IG →
      manda la de IG; no publicado → manda la local de siempre;
      publicado sin portada IG → local, como hoy.
   §C cableado: server.js invoca la sincronización dentro del refresco
      de la home (donde ya se lee la media oficial), db.js trae las
      columnas, y los sellos BUILD/PZ_BUILD/?v= están en paridad.
   Uso: node test-lote-portada-espejo.js  (corre sobre el árbol release) */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? String(extra).slice(0, 220) : ''); }
};

// ---------- §A: sincronizador contra DB descartable ----------
console.log('— §A ig-cover-sync: espejo de portadas contra la lectura oficial');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-portada-espejo-'));
const db = require('./db').db || require('./db');
const sync = require('./ig-cover-sync');

ok('la migración creó posts.ig_cover_path', (() => {
  try { db.prepare('SELECT ig_cover_path FROM posts LIMIT 1').get(); return true; } catch (e) { return false; }
})());
ok('la migración creó posts.ig_cover_src', (() => {
  try { db.prepare('SELECT ig_cover_src FROM posts LIMIT 1').get(); return true; } catch (e) { return false; }
})());

const uid = Number(db.prepare(`INSERT INTO users (email, password_hash) VALUES ('portada@x.example', 'x')`).run().lastInsertRowid);
const otro = Number(db.prepare(`INSERT INTO users (email, password_hash) VALUES ('portada2@x.example', 'x')`).run().lastInsertRowid);
const ins = db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, media_type, cover_path, ig_permalink, published_at)
  VALUES (?, '/media/v.mp4', 'cap', ?, ?, ?, ?, '2026-12-01 00:00:00')`);
const pReel = Number(ins.run(uid, 'published', 'video', '/media/v-cover.jpg', 'https://www.instagram.com/reel/AAA111/').lastInsertRowid); // el caso del dueño
const pBorrador = Number(ins.run(uid, 'scheduled', 'video', '/media/v2-cover.jpg', '').lastInsertRowid); // no publicado: jamás se toca
const pFoto = Number(ins.run(uid, 'published', 'image', '', 'https://www.instagram.com/p/BBB222/').lastInsertRowid); // foto: fuera de alcance
const pAjeno = Number(ins.run(otro, 'published', 'video', '', 'https://www.instagram.com/reel/AAA111/').lastInsertRowid); // mismo shortcode, otro dueño
const cover = (id) => db.prepare('SELECT ig_cover_path, ig_cover_src, cover_path FROM posts WHERE id = ?').get(id);

const THUMB1 = 'https://scontent.cdninstagram.com/thumb-elegida-1.jpg';
const THUMB2 = 'https://scontent.cdninstagram.com/thumb-elegida-2.jpg';
let locCalls = [];
const locOk = async (urls) => { locCalls.push(urls[0]); return ['/media/igthumb-localizada.jpg']; };
const item = (thumb) => [{ type: 'GraphVideo', shortcode: 'AAA111', thumb, taken_at: 1796162434 }];

(async () => {
  // 1) Primera sincronización: la portada IG queda en la fila publicada.
  let r = await sync.syncPublishedCovers(db, uid, item(THUMB1), { mediaDir: '/tmp', localize: locOk });
  ok('sync inicial: 1 actualizada', r.updated === 1 && r.matched === 1, JSON.stringify(r));
  ok('la fila guarda la copia local y la URL vigente', cover(pReel).ig_cover_path === '/media/igthumb-localizada.jpg' && cover(pReel).ig_cover_src === THUMB1, JSON.stringify(cover(pReel)));
  ok('la portada local NO se pisa (queda de respaldo)', cover(pReel).cover_path === '/media/v-cover.jpg');
  ok('el no publicado no se toca', !cover(pBorrador).ig_cover_path && !cover(pBorrador).ig_cover_src);
  ok('la foto publicada no se toca', !cover(pFoto).ig_cover_path);
  ok('el posteo de OTRO usuario con el mismo shortcode no se toca', !cover(pAjeno).ig_cover_path);

  // 2) Misma lectura de nuevo: sin re-descarga (la URL no cambió).
  locCalls = [];
  r = await sync.syncPublishedCovers(db, uid, item(THUMB1), { mediaDir: '/tmp', localize: locOk });
  ok('misma portada: 0 actualizaciones y 0 descargas', r.updated === 0 && r.fresh === 1 && locCalls.length === 0, JSON.stringify(r));

  // 3) El dueño cambia la portada en IG: thumbnail nuevo → se aplica.
  r = await sync.syncPublishedCovers(db, uid, item(THUMB2), { mediaDir: '/tmp', localize: locOk });
  ok('portada cambiada en IG: se sincroniza la nueva', r.updated === 1 && cover(pReel).ig_cover_src === THUMB2, JSON.stringify(r));

  // 4) Lectura vacía o sin el posteo: la portada guardada NO se borra.
  r = await sync.syncPublishedCovers(db, uid, [], { mediaDir: '/tmp', localize: locOk });
  ok('lectura vacía: nada se toca', r.updated === 0 && cover(pReel).ig_cover_src === THUMB2);
  r = await sync.syncPublishedCovers(db, uid, [{ type: 'GraphVideo', shortcode: 'ZZZ999', thumb: THUMB1 }], { mediaDir: '/tmp', localize: locOk });
  ok('sin pareja local: nada se toca', r.matched === 0 && cover(pReel).ig_cover_src === THUMB2);

  // 5) Ítems que no son video (foto/carrusel oficiales): fuera.
  r = await sync.syncPublishedCovers(db, uid, [
    { type: 'GraphImage', shortcode: 'BBB222', thumb: THUMB1 },
    { type: 'GraphSidecar', shortcode: 'BBB222', thumb: THUMB1 },
  ], { mediaDir: '/tmp', localize: locOk });
  ok('foto/carrusel oficiales no sincronizan portada', r.seen === 0 && !cover(pFoto).ig_cover_path, JSON.stringify(r));

  // 6) La localización falla (CDN caída): la fila conserva la anterior.
  const locFalla = async () => { throw new Error('cdn caída'); };
  const THUMB3 = 'https://scontent.cdninstagram.com/thumb-elegida-3.jpg';
  r = await sync.syncPublishedCovers(db, uid, item(THUMB3), { mediaDir: '/tmp', localize: locFalla });
  ok('fallo de localización: cuenta failed y la fila queda como estaba', r.failed === 1 && cover(pReel).ig_cover_src === THUMB2, JSON.stringify(r));
  const locNula = async () => [null];
  r = await sync.syncPublishedCovers(db, uid, item(THUMB3), { mediaDir: '/tmp', localize: locNula });
  ok('localización sin imagen válida: la fila queda como estaba', r.failed === 1 && cover(pReel).ig_cover_src === THUMB2, JSON.stringify(r));

  // ---------- §B: hfCoverState real de app.js ----------
  console.log('— §B hfCoverState (app.js): qué portada pinta la celda');
  const appSrc = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  const m = appSrc.match(/function hfCoverState\(p\) \{[\s\S]*?\n\}/);
  ok('hfCoverState se extrajo de app.js', !!m);
  const hfCoverState = vm.runInNewContext(m[0] + '\n;hfCoverState;', {});
  const pub = { status: 'published', media_type: 'video', cover_path: '/media/local.jpg', cover_origin: '', cover_pos: 50, ig_cover_path: '/media/igthumb-localizada.jpg' };
  let st = hfCoverState(pub);
  ok('publicado con portada IG: manda la de Instagram', st.has && st.path === '/media/igthumb-localizada.jpg' && st.ig === true, JSON.stringify(st));
  st = hfCoverState(Object.assign({}, pub, { status: 'scheduled' }));
  ok('NO publicado con ig_cover_path residual: manda la local (el espejo es solo de publicados)', st.path === '/media/local.jpg' && !st.ig, JSON.stringify(st));
  st = hfCoverState(Object.assign({}, pub, { ig_cover_path: '' }));
  ok('publicado sin portada IG: la local de siempre', st.has && st.path === '/media/local.jpg' && !st.ig, JSON.stringify(st));
  st = hfCoverState({ status: 'scheduled', media_type: 'video', cover_path: '/media/elegida.jpg', cover_origin: 'frame@3.5', cover_pos: 30 });
  ok('portada elegida en la app (frame@) intacta: user=true y su encuadre', st.user === true && st.pos === 30 && st.path === '/media/elegida.jpg', JSON.stringify(st));
  st = hfCoverState({ status: 'published', media_type: 'video', cover_path: '', ig_cover_path: '' });
  ok('sin ninguna portada: has=false (la celda cae al primer frame, como hoy)', st.has === false, JSON.stringify(st));

  // ---------- §C: cableado y sellos ----------
  console.log('— §C cableado del lote y paridad de sellos');
  const serverSrc = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const dbSrc = fs.readFileSync(path.join(__dirname, 'db.js'), 'utf8');
  const indexSrc = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
  ok("server.js importa ig-cover-sync", /require\('\.\/ig-cover-sync'\)/.test(serverSrc));
  const iRefresh = serverSrc.indexOf('async function homeProfileReadAndStore');
  const iSync = serverSrc.indexOf('syncPublishedCovers');
  ok('la sincronización se invoca dentro de homeProfileReadAndStore (la cadencia del refresco de la home)', iRefresh > 0 && iSync > iRefresh, `refresh@${iRefresh} sync@${iSync}`);
  ok('db.js migra ig_cover_path e ig_cover_src', /ADD COLUMN ig_cover_path/.test(dbSrc) && /ADD COLUMN ig_cover_src/.test(dbSrc));
  const buildServer = (serverSrc.match(/20261105-v\d+/) || [])[0];
  const buildApp = (appSrc.match(/20261105-v\d+/) || [])[0];
  ok('paridad BUILD_ID server.js = PZ_BUILD app.js', !!buildServer && buildServer === buildApp, `${buildServer} vs ${buildApp}`);
  ok('index.html referencia el app.js versionado del lote', /app\.js\?v=\d+/.test(indexSrc));

  console.log(`\nPORTADA-ESPEJO: ${passed} ok · ${failed} mal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('suite error:', e); process.exit(1); });
