// test-lotecarruselgesto.js — LOTE CARRUSEL GESTO PROPIO (reporte Valentino 2/11 04:32)
// Uso: node test-lotecarruselgesto.js [dir]  (dir = raíz del árbol; default: __dirname)
// En iOS TODAVÍA no se desliza para ver la 2da foto, pese a v538 en vivo
// (pan-x + puntitos). El paso previsto en el propio lote v538 era este:
// un handler de gesto propio sobre el track, NO otro cambio de CSS.
//
// (SUPERSEDIDO · LOTE CARRUSEL-CON-DESLIZAR · v1433 · 29/11: el dueño
// pidió el deslizamiento «exactamente igual a instagram» y reforzó:
// «tiene que funcionar perfecto. Igual a instagram lo bien que
// funciona al deslizar». Instagram se siente así porque el gesto lo
// resuelve el sistema, no un script: el gesto casero por JS
// (pzCarGest*, que movía scrollLeft a mano en touchmove) SALE entero,
// y con él la regla touch-action:pan-x de v538 (probado en Chromium:
// con pan-x el gesto vertical que nace sobre el carrusel quedaba
// muerto). La navegación queda en el scroll nativo con scroll-snap
// mandatory + overflow-y:hidden en el track, con la desambiguación de
// ejes del navegador. En escritorio el marco se arrastra con el mouse
// (PZ_CAR_DRAG, pointer SOLO tipo mouse). Esta suite afirma la verdad
// nueva; el gesto vivo se verifica en test-lote-carrusel-deslizar.js.)
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = process.argv[2] || __dirname;
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; console.log('  ✗ FALLO: ' + label); } };
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');

console.log('— 1. El gesto casero por JS salió entero —');
ok(app.includes('(LOTE CARRUSEL-CON-DESLIZAR'), 'bloque del lote presente en app.js');
ok(!app.includes('function pzCarGestDecide'), 'sin pzCarGestDecide');
ok(!app.includes('function pzCarGestSnap'), 'sin pzCarGestSnap');
ok(!app.includes('function pzCarGestFinish'), 'sin pzCarGestFinish');
ok(!app.includes('PZ_CAR_GEST'), 'sin estado PZ_CAR_GEST');
ok(!app.includes('pzCarGest'), 'sin rastro de la familia pzCarGest* (el scrollLeft a mano que queda es SOLO el arrastre con mouse de PZ_CAR_DRAG)');
ok(!app.includes("closest('.hf-d-track')") || !app.includes('touchstart'), 'sin handlers touchstart/touchmove delegados sobre el track');

console.log('— 2. La forma nativa que lo reemplaza —');
ok(/\.hf-d-track\{[^}]*scroll-snap-type:x mandatory/.test(css), '.hf-d-track con scroll-snap mandatory');
ok(/\.hf-d-track\{[^}]*overflow-y:hidden/.test(css), '.hf-d-track con overflow-y hidden (no captura el gesto vertical)');
ok(!/\.hf-d-track\{[^}]*touch-action/.test(css) && !css.includes('.igmock-media-car .hf-d-track{touch-action'), 'sin touch-action restrictivo en el marco (ni la regla v538)');
ok(app.includes('PZ_CAR_DRAG') && app.includes("e.pointerType !== 'mouse'"), 'arrastre de escritorio SOLO mouse (el táctil queda 100% nativo)');
ok(app.includes("classList.add('pz-dragging')") && css.includes('.hf-d-track.pz-dragging'), 'el snap se suelta solo durante el arrastre con mouse');

console.log('— 3. Intacto: syncs por scroll y puntitos —');
ok(app.includes("classList.contains('hf-d-track')") && app.includes("t.closest('.igmock')"), 'sync por scroll de la tarjeta intacto');
ok(app.includes("ov.querySelectorAll('.hf-d-dots i')") && app.includes("q('.hf-d-track')"), 'detalle conserva su sync propio');
ok(app.includes("document.querySelector('.apv-media .hf-d-track')"), 'aprobación conserva su sync propio');
ok(app.includes("closest('.hf-d-dots i')"), 'puntitos clicables intactos');

console.log(`\ntest-lotecarruselgesto: ${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
