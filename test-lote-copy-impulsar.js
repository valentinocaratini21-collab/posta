#!/usr/bin/env node
// LOTE COPY-IMPULSAR + ENCABEZADO-POSTEO v1487 (provisorio v1480,
// re-sellado por el liberador por monotonicidad — aterriza tras el
// v1486 vivo —; órdenes de Valentino,
// 2026-12-01 23:02, sobre su captura de Inicio):
//  (a) Donde la app RECOMIENDA un posteo para impulsar, el encabezado
//      pasa a ser la voz de Posty: «Posty recomienda impulsar este
//      posteo» / EN «Posty recommends boosting this post». Superficies:
//      la tarjeta del día de la tira de Inicio (pzHoyTiraDetalleHTML,
//      rama recomendado) y la tarjeta de la pantalla Ads
//      (pz-ads-kick, rama p.recomendado). La línea de motivo con los
//      datos reales NO cambia (se verifica byte-idéntica contra la
//      base: pzAdsRecLinea y pzBoostRecTexto intactas) y el botón y su
//      comportamiento tampoco.
//  (b) El encabezado de la tarjeta del posteo (pzHoyMarcoIGHTML: bloque
//      del día y próximo posteo en Inicio + héroe del detalle del
//      posteo) muestra la FOTO REAL de Instagram de la cuenta: si el
//      perfil en vivo (pzCurProfGet) no cargó o cargó sin foto, cae al
//      perfil de Inicio (pzHomeProfGet, la misma foto que el
//      encabezado de Inicio ya muestra). La inicial queda SOLO si la
//      cuenta no tiene foto en ningún perfil cargado.
//  (c) Fuera el «•••» decorativo del encabezado: sale el span
//      .pz-ig-dots del marco IG y el span .igmock-dots decorativo de
//      weekCardHTML (rama no-simple). El botón de menú REAL de la
//      tarjeta simple (igmock-dots-btn, data-pc-act="det-menu") queda.
// Control: CI_CONTROL=1 CI_TREE=<base v1478> → los chequeos de
// comportamiento nuevo se invierten y deben reproducir los defectos
// (título viejo, inicial en vez de foto, puntitos presentes).
// Uso: node test-lote-copy-impulsar.js
//   CI_TREE=<árbol>  CI_BUILD=20261105-v1487  CI_V=1060
//   CI_BASE_APP=<app.js base para el control de identidad de motivos>
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
};

const CONTROL = process.env.CI_CONTROL === '1';
const TREE = process.env.CI_TREE || __dirname;
const BUILD = process.env.CI_BUILD || '20261105-v1487';
const V = process.env.CI_V || '1060';
const appSrc = fs.readFileSync(path.join(TREE, 'public', 'app.js'), 'utf8');
const srvSrc = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
const idxSrc = fs.readFileSync(path.join(TREE, 'public', 'index.html'), 'utf8');

const ES_NEW = 'Posty recomienda impulsar este posteo';
const EN_NEW = 'Posty recommends boosting this post';

function region(src, startMarker) {
  const i = src.indexOf(startMarker);
  if (i < 0) return '';
  const j = src.indexOf('\nfunction ', i + startMarker.length);
  return src.slice(i, j < 0 ? undefined : j);
}
function extractFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return '';
  let depth = 0, k = src.indexOf('{', i);
  const start = k;
  for (; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (depth === 0) return src.slice(i, k + 1); }
  }
  return '';
}

console.log('§A — estático acotado por superficie');
{
  const tira = region(appSrc, 'function pzHoyTiraDetalleHTML(');
  ok('A1 tira: función presente', tira.length > 1000);
  if (!CONTROL) {
    ok('A1 tira: título ES nuevo en la rama recomendado', tira.includes("'" + ES_NEW + "'"));
    ok('A1 tira: título EN nuevo en la rama recomendado', tira.includes("'" + EN_NEW + "'"));
    const tiraCode = tira.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    ok('A1 tira: título viejo fuera del CÓDIGO de la función (la cita histórica del comentario queda)', !tiraCode.includes('Recomendación de Posty') && !tiraCode.includes('Recommended by Posty'));
  } else {
    ok('A1 tira (control): título viejo presente', tira.includes('Recomendación de Posty'));
    ok('A1 tira (control): título nuevo ausente', !tira.includes(ES_NEW));
  }
  const kickAt = appSrc.indexOf('pz-ads-kick');
  const kickWin = kickAt >= 0 ? appSrc.slice(Math.max(0, kickAt - 200), kickAt + 500) : '';
  ok('A2 ads: tarjeta pz-ads-kick presente', kickAt >= 0);
  if (!CONTROL) {
    ok('A2 ads: kick recomendado ES nuevo', kickWin.includes(ES_NEW));
    ok('A2 ads: kick recomendado EN nuevo', kickWin.includes(EN_NEW));
    ok('A2 ads: kick viejo fuera de la ventana', !kickWin.includes('POSTY RECOMIENDA') && !kickWin.includes('POSTY RECOMMENDS'));
    ok('A2 ads: ramas genéricas intactas (sin posteo / tu elección)', kickWin.includes('IMPULSAR UN POSTEO') && kickWin.includes('TU ELECCIÓN'));
  } else {
    ok('A2 ads (control): kick viejo presente', kickWin.includes('POSTY RECOMIENDA'));
  }
  const marco = region(appSrc, 'function pzHoyMarcoIGHTML(');
  ok('A3 marco: función presente', marco.length > 1000);
  if (!CONTROL) {
    ok('A3 marco: cae al perfil de Inicio (pzHomeProfGet)', marco.includes('pzHomeProfGet'));
    ok('A3 marco: sin span pz-ig-dots en el encabezado', !marco.includes('pz-ig-dots'));
    ok('A3 app.js: cero ocurrencias de pz-ig-dots', !appSrc.includes('pz-ig-dots'));
  } else {
    ok('A3 marco (control): sin fallback a pzHomeProfGet en el marco', !marco.includes('pzHomeProfGet'));
    ok('A3 marco (control): span pz-ig-dots presente', marco.includes('pz-ig-dots'));
  }
  const week = region(appSrc, 'function weekCardHTML(');
  ok('A4 weekCard: función presente', week.length > 1000);
  if (!CONTROL) {
    ok('A4 weekCard: rama no-simple ya no emite el span decorativo', week.includes("simple ? menuBtnHTML : ''"));
    ok('A4 app.js: el span igmock-dots decorativo no existe más', !appSrc.includes('<span class="igmock-dots" aria-hidden="true">'));
    ok('A4 weekCard: el botón de menú REAL (simple) queda', week.includes('igmock-dots-btn') && week.includes('data-pc-act="det-menu"'));
  } else {
    ok('A4 weekCard (control): span decorativo presente', week.includes('<span class="igmock-dots" aria-hidden="true">'));
  }
  ok('A5 sellos: BUILD_ID ' + BUILD, srvSrc.includes("const BUILD_ID = '" + BUILD + "';"));
  ok('A5 sellos: PZ_BUILD ' + BUILD, appSrc.includes("const PZ_BUILD = '" + BUILD + "';"));
  ok('A5 sellos: index app.js?v=' + V, idxSrc.includes('<script src="/app.js?v=' + V + '"></script>'));
  // A6 — la línea de motivo NO se toca: identidad byte a byte contra la base.
  const baseAppPath = process.env.CI_BASE_APP || path.join(__dirname, '..', 'base-v1478', 'public', 'app.js');
  if (!CONTROL && fs.existsSync(baseAppPath)) {
    const baseSrc = fs.readFileSync(baseAppPath, 'utf8');
    for (const fn of ['pzAdsRecLinea', 'pzBoostRecTexto']) {
      const a = extractFn(baseSrc, fn), b = extractFn(appSrc, fn);
      ok('A6 motivo intacto: ' + fn + ' byte-idéntica base↔release', a.length > 0 && a === b);
    }
  } else if (!CONTROL) {
    console.log('  · A6 omitido: no se encontró la base en', baseAppPath);
  }
}

console.log('§B — comportamiento (vm, funciones reales extraídas)');
{
  const sandbox = {
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    pzIc: () => '',
    mv: (s) => s,
    HF_D_HEART: '', HF_D_COMMENT: '', HF_D_SHARE: '', HF_D_SAVE: '',
    PZ_IG_MAS_CORTE: 150,
    CUR: null, HOME: null, MEJOR: null,
    pzCurProfGet: () => sandbox.CUR,
    pzHomeProfGet: () => sandbox.HOME,
    pzRitmoDias: () => null,
    pzHoyCuandoCorto: () => '',
    pzIsPubReal: () => true,
    pzHoyPillSalida: () => '',
    pzHoyCuentaSaleTxt: () => '',
    pzHoyMotivoTxt: () => '',
    pzHoyVaciaPromesaHTML: () => 'VACIA',
    pzIgFechaTxt: () => '',
  };
  sandbox.PZ_HOY_MEJOR = null;
  vm.createContext(sandbox);
  const marcoSrc = extractFn(appSrc, 'pzHoyMarcoIGHTML');
  const tiraSrc = extractFn(appSrc, 'pzHoyTiraDetalleHTML');
  ok('B0 extracción del marco IG', marcoSrc.length > 1000);
  ok('B0 extracción de la tarjeta de la tira', tiraSrc.length > 1000);
  vm.runInContext(marcoSrc + '\n' + tiraSrc, sandbox);
  const post = { id: 7, status: 'scheduled', media_type: 'image', image_path: '/img/post.jpg', caption: 'Un posteo de prueba' };
  const PIC_HOME = 'https://ig.example/foto-home.jpg';
  const PIC_CUR = 'https://ig.example/foto-vivo.jpg';

  sandbox.CUR = null; sandbox.HOME = { username: 'casa.test', pic: PIC_HOME };
  const h1 = sandbox.pzHoyMarcoIGHTML(post, {});
  if (!CONTROL) {
    ok('B1 marco: sin perfil en vivo, usa la foto del perfil de Inicio', h1.includes('<img class="hf-d-ava" src="' + PIC_HOME + '"'), h1.slice(0, 200));
    ok('B1 marco: sin inicial cuando hay foto', !h1.includes('hf-d-ava-l'));
  } else {
    ok('B1 marco (control): reproduce el defecto — inicial en vez de foto', h1.includes('hf-d-ava-l') && !h1.includes(PIC_HOME), h1.slice(0, 200));
  }
  if (!CONTROL) ok('B1 marco: sin «•••» ni pz-ig-dots en el encabezado', !h1.includes('•••') && !h1.includes('pz-ig-dots'), h1.slice(0, 200));
  if (CONTROL) ok('B1 marco (control): el «•••» decorativo está en la base', h1.includes('•••'));

  sandbox.CUR = { username: 'casa.test', pic: PIC_CUR }; sandbox.HOME = { username: 'casa.test', pic: PIC_HOME };
  const h2 = sandbox.pzHoyMarcoIGHTML(post, {});
  ok('B2 marco: el perfil en vivo manda cuando tiene foto', h2.includes('<img class="hf-d-ava" src="' + PIC_CUR + '"'), h2.slice(0, 200));

  sandbox.CUR = { username: 'casa.test' }; sandbox.HOME = { username: 'casa.test', pic: PIC_HOME };
  const h3 = sandbox.pzHoyMarcoIGHTML(post, {});
  if (!CONTROL) ok('B3 marco: perfil en vivo sin foto → cae a la foto de Inicio', h3.includes('<img class="hf-d-ava" src="' + PIC_HOME + '"'), h3.slice(0, 200));
  else ok('B3 marco (control): perfil en vivo sin foto → inicial (defecto)', h3.includes('hf-d-ava-l'));

  sandbox.CUR = { username: 'casa.test' }; sandbox.HOME = null;
  const h4 = sandbox.pzHoyMarcoIGHTML(post, {});
  ok('B4 marco: sin foto en ningún perfil → inicial (fallback legítimo)', h4.includes('<span class="hf-d-ava hf-d-ava-l">C</span>'), h4.slice(0, 200));

  const dia = { idx: 2, esHoy: true, revelado: true, post: { id: 555, status: 'published', caption: 'El posteo recomendado', image_path: '/img/rec.jpg', ig_state: '' } };
  sandbox.PZ_HOY_MEJOR = { post_id: 555, reach: 2400, likes: 40, comments: 5, saved: 12, shares: 3 };
  const t1 = sandbox.pzHoyTiraDetalleHTML(dia, {});
  if (!CONTROL) {
    ok('B5 tira ES: título «' + ES_NEW + '»', t1.includes('<b>' + ES_NEW + '</b>'), t1.slice(0, 300));
    ok('B5 tira ES: el motivo con datos reales sigue debajo', t1.includes('llegó a 2.400 personas') && t1.includes('12 guardados'));
    ok('B5 tira ES: el botón Impulsar y su cableado no cambian', t1.includes('data-pz-boost-post="555"') && t1.includes('pz-hoy-imp-mini'));
    const t2 = sandbox.pzHoyTiraDetalleHTML(dia, { en: true });
    ok('B6 tira EN: título «' + EN_NEW + '»', t2.includes('<b>' + EN_NEW + '</b>'), t2.slice(0, 300));
  } else {
    ok('B5 tira (control): título viejo «Recomendación de Posty»', t1.includes('<b>Recomendación de Posty</b>'), t1.slice(0, 300));
  }
  sandbox.PZ_HOY_MEJOR = { post_id: 999, reach: 2400, likes: 40, comments: 5, saved: 12, shares: 3 };
  const t3 = sandbox.pzHoyTiraDetalleHTML(dia, {});
  ok('B7 tira: posteo NO recomendado conserva su título de día', t3.includes('<b>Miércoles · hoy</b>') && !t3.includes(ES_NEW) && !t3.includes('Recomendación de Posty'), t3.slice(0, 300));
  ok('B7 tira: posteo NO recomendado conserva su botón Impulsar', t3.includes('data-pz-boost-post="555"'));
}

console.log(`\nRESULTADO: ${passed} ok · ${failed} fail${CONTROL ? ' (CONTROL sobre base)' : ''}`);
process.exit(failed ? 1 : 0);
