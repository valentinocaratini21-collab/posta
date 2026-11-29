'use strict';
/*
 * LOTE SIN-PILL-SALE-HOY (dueño 29/11, con captura del detalle):
 * la píldora verde gigante «Sale hoy · 19:00 ✓» SALE del DETALLE del
 * posteo (el héroe de pzHoyCardHTML). Su razón, textual: «Ya dice
 * varias veces que sale hoy 19:00» — la hora ya vive en la chapita de
 * la tile («Hoy · 19:00») y en la tira de la semana.
 *
 * ALCANCE EXACTO de este lote:
 *  - Solo cae el CASO HOY de esa píldora y SOLO en el héroe (el
 *    detalle). Los demás estados de la MISMA píldora quedan intactos:
 *    «Sale mañana · 19:00 ✓» · «Sale en N días · 19:00 ✓» · el
 *    fallback de fecha de hfChipText («Sale vie 5 · 19:00 ✓»).
 *  - La compacta (la otra rama de pzHoyCardHTML) conserva su zona:
 *    su «Sale hoy · 19:00 ✓» NO se toca en este lote.
 *  - pillSaleOk y pzHoyPillSalida no cambian: el corte vive en el
 *    héroe (accionesHero), que es el render del detalle.
 *  - El detalle conserva su orden de v1400: media · caption · editor
 *    (oculto) · [sin píldora hoy] · tira de voz · fila compacta de
 *    acciones (Editar/Frenar/Eliminar/Rehacer, mismos data-*).
 *
 * La cadena de la píldora se ejercita con las funciones REALES
 * (pcParseDate/pzWhenRelDay/pzHoyHoraCorta/hfChipText/
 * pzHoyPillSalida/pzHoyCardHTML extraídas del app.js del árbol).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let okN = 0, malN = 0;
const ok = (name, cond) => { if (cond) { okN++; } else { malN++; console.log('  MAL: ' + name); } };

const APP = fs.readFileSync(path.join(__dirname, 'public/app.js'), 'utf8');
const IDX = fs.readFileSync(path.join(__dirname, 'public/index.html'), 'utf8');
const SRV = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

// ---------- Estáticos: sellos y forma del corte ----------
ok('S1: BUILD de server.js en v1409', /20261105-v1409/.test(SRV));
ok('S2: PZ_BUILD de app.js en v1409 (paridad)', APP.includes('20261105-v1409'));
ok('S3: index ES sirve app.js?v=993', IDX.includes('app.js?v=993'));
ok('S4: el corte del héroe existe (accionesHero + comentario del lote)',
  APP.includes('SIN-PILL-SALE-HOY') && APP.includes('const accionesHero'));
ok('S5: el héroe usa accionesHero y la compacta conserva ${acciones}',
  APP.includes('+ accionesHero') && APP.includes('${acciones}${notaOk}'));
ok('S6: pillSaleOk intacto (la transformación «Sale …✓» sigue definida)',
  APP.includes("t.replace('Se postea ', 'Sale ')") && APP.includes('pz-hoy-sale-ok'));

// ---------- VM con las funciones reales ----------
function extractFn(src, name) {
  let i = src.indexOf('function ' + name + '(');
  if (i === -1) throw new Error('no fn: ' + name);
  if (src.slice(Math.max(0, i - 6), i) === 'async ') i -= 6;
  let d = 0; const j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  throw new Error('sin cierre: ' + name);
}
const escFn = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const sandbox = {
  esc: escFn,
  mv: (x) => x,
  pzIc: (n) => `<i data-ic="${n}"></i>`,
  pzVozStripHTML: (p) => '<section class="pz-voz" data-pz-voz-stub="' + (p && p.id) + '"></section>',
  pzHoyCuandoCorto: () => '',
  pcTz: () => 'America/Argentina/Buenos_Aires',
  ME: { lang: 'es' },
  console,
};
vm.createContext(sandbox);
for (const n of ['pcParseDate', 'pzWhenRelDay', 'pzHoyHoraCorta', 'hfChipText', 'pzHoyPillSalida', 'hfRedoLeft', 'hfRedoLineHTML', 'pzHoyCardHTML']) {
  vm.runInContext(extractFn(APP, n), sandbox);
}
const pzHoyCardHTML = vm.runInContext('pzHoyCardHTML', sandbox);

const TZ = 'America/Argentina/Buenos_Aires';
const parts = {};
for (const p of new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())) parts[p.type] = p.value;
const sqlDia = (n) => new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + n, 22, 0, 0)).toISOString().slice(0, 19).replace('T', ' ');
const post = (over) => Object.assign({
  id: 42, status: 'scheduled', approval: 'auto', media_type: 'image',
  image_path: '/media/x.jpg', caption: 'La torta de pera del domingo',
  scheduled_at: sqlDia(0), redo_left: 2,
}, over);
const HERO = { hero: true, sinCuando: true, tz: TZ };

// — A: ES héroe, sale HOY → sin píldora; el resto del orden intacto —
const hHoy = pzHoyCardHTML(post({}), Object.assign({ en: false }, HERO));
ok('A1: héroe de hoy SIN la píldora verde (ni clase ni texto)',
  !hHoy.includes('pz-hoy-sale-ok') && !hHoy.includes('Sale hoy'));
ok('A2: héroe de hoy conserva caption + editor oculto + voz + fila compacta',
  hHoy.includes('pz-hoy-hero-caption') && hHoy.includes('data-pz-hoy-editbox') &&
  hHoy.includes('data-pz-voz-stub') && hHoy.includes('pz-hoy-acts-min'));
ok('A3: héroe de hoy conserva Editar/Frenar/Eliminar con sus data-* de siempre',
  hHoy.includes('data-pz-hoy-editar="42"') && hHoy.includes('data-pz-hoy-frenar="42"') && hHoy.includes('data-pz-hoy-eliminar="42"'));
ok('A4: orden sin hueco: caption < voz < acciones',
  hHoy.indexOf('pz-hoy-hero-caption') > -1 &&
  hHoy.indexOf('pz-hoy-hero-caption') < hHoy.indexOf('data-pz-voz-stub') &&
  hHoy.indexOf('data-pz-voz-stub') < hHoy.indexOf('pz-hoy-acts-min'));

// — B: ES héroe, sale MAÑANA → la píldora queda, en su lugar de v1400 —
const hMan = pzHoyCardHTML(post({ scheduled_at: sqlDia(1) }), Object.assign({ en: false }, HERO));
ok('B1: héroe de mañana CONSERVA «Sale mañana · 19:00 ✓»',
  hMan.includes('pz-hoy-sale-ok') && hMan.includes('Sale mañana · 19:00 ✓'));
ok('B2: orden de v1400 intacto: caption < píldora < voz < acciones',
  hMan.indexOf('pz-hoy-hero-caption') < hMan.indexOf('pz-hoy-sale-ok') &&
  hMan.indexOf('pz-hoy-sale-ok') < hMan.indexOf('data-pz-voz-stub') &&
  hMan.indexOf('data-pz-voz-stub') < hMan.indexOf('pz-hoy-acts-min'));

// — C: ES héroe, en 3 días → «Sale en 3 días · 19:00 ✓» intacto —
const h3 = pzHoyCardHTML(post({ scheduled_at: sqlDia(3) }), Object.assign({ en: false }, HERO));
ok('C1: héroe en 3 días CONSERVA «Sale en 3 días · 19:00 ✓»',
  h3.includes('Sale en 3 días · 19:00 ✓'));

// — D: ES héroe, en 10 días → fallback hfChipText intacto —
const h10 = pzHoyCardHTML(post({ scheduled_at: sqlDia(10) }), Object.assign({ en: false }, HERO));
ok('D1: héroe en 10 días CONSERVA la píldora de fecha (fallback, sin «hoy»)',
  h10.includes('pz-hoy-sale-ok') && /Sale \S+ \d+ · 19:00 ✓/.test(h10) && !h10.includes('Sale hoy'));

// — E/F: espejo EN —
const hHoyEn = pzHoyCardHTML(post({}), Object.assign({ en: true }, HERO));
ok('E1: héroe EN de hoy SIN «Goes out today» ni píldora',
  !hHoyEn.includes('pz-hoy-sale-ok') && !hHoyEn.includes('Goes out today'));
const hManEn = pzHoyCardHTML(post({ scheduled_at: sqlDia(1) }), Object.assign({ en: true }, HERO));
ok('F1: héroe EN de mañana CONSERVA «Goes out tomorrow · 07:00 PM ✓»',
  hManEn.includes('Goes out tomorrow · ') && hManEn.includes('PM ✓') && hManEn.includes('pz-hoy-sale-ok'));

// — G: la COMPACTA no se toca: su «Sale hoy» sigue —
const hComp = pzHoyCardHTML(post({}), { sinCuando: true, tz: TZ, en: false });
ok('G1: compacta de hoy CONSERVA «Sale hoy · 19:00 ✓» (fuera del alcance)',
  hComp.includes('pz-hoy-sale-ok') && hComp.includes('Sale hoy · 19:00 ✓'));

// — H/I: estados que nunca llevaron esta píldora, sin cambios —
const hDraft = pzHoyCardHTML(post({ status: 'draft' }), Object.assign({ en: false }, HERO));
ok('H1: borrador sin píldora, como siempre', !hDraft.includes('pz-hoy-sale-ok'));
const hPub = pzHoyCardHTML(post({ status: 'published' }), Object.assign({ en: false }, HERO));
ok('I1: publicado sin píldora y su Editar va al chat (data-pz-hoy-cambiar)',
  !hPub.includes('pz-hoy-sale-ok') && hPub.includes('data-pz-hoy-cambiar="42"'));

console.log(`SIN-PILL-SALE-HOY: ${okN} ok · ${malN} mal`);
process.exit(malN ? 1 : 0);
