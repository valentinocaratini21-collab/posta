// test-lote-juli-v1549.js — SALE-MENOS-SIN-DESCUENTO (Juli, 2026-12-12)
// «Esta semana Aceite siciliano sale menos en La Vita é Bella: te
// contamos por qué» (id real 888, cuenta 161 La Vita, programado hoy
// 21:00 ART): la fórmula h01 dice «sale menos» pero PRICE_FORMULA solo
// conocía «te sale menos» (h03) — h01 no exigía precio/promo real y el
// tema entró como rótulo capitalizado sin artículo. El cuerpo trae
// precio de lista ($85.000), ningún descuento y ningún porqué.
// Pre-fix verificado contra HEAD v1548: hookFits(h01, sin precio)=true
// y captionOpenIsGarbled(apertura 888)=false. Fix: «sale menos» en
// PRICE_FORMULA + firma (n) LINT v16 + caption-style ES ítem 41.
const hooks = require('./hooks.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const h01 = hooks.HOOKS.find(h => h.id === 'h01');
const h03 = hooks.HOOKS.find(h => h.id === 'h03');
check('h01 sin precio NO encaja (888)', hooks.hookFits(h01, { tema: 'el aceite siciliano', negocio: 'La Vita é Bella', hasPrice: false }) === false);
check('h01 con precio encaja (control)', hooks.hookFits(h01, { tema: 'el aceite siciliano', negocio: 'La Vita é Bella', hasPrice: true }) === true);
check('h03 sin precio sigue sin encajar', hooks.hookFits(h03, { tema: 'el almuerzo ejecutivo', negocio: 'La Esquina', hasPrice: false }) === false);
check('lint: apertura 888 real es empalme', hooks.captionOpenIsGarbled('Esta semana Aceite siciliano sale menos en La Vita é Bella: te contamos por qué', 'La Vita é Bella') === true);
check('lint: tema sano con artículo NO se marca', hooks.captionOpenIsGarbled('Esta semana el aceite siciliano sale menos en La Vita é Bella: te contamos por qué', 'La Vita é Bella') === false);
check('lint: ejemplo del banco NO se marca', hooks.captionOpenIsGarbled('Esta semana la merienda sale menos en Café Alvear: te contamos por qué', 'Café Alvear') === false);
check('lint: nombre propio en el slot NO se marca', hooks.captionOpenIsGarbled('Esta semana Don Manuel sale menos en La Vita é Bella: te contamos por qué', 'La Vita é Bella') === false);
check('lint: apertura 841 sigue marcada (firma m)', hooks.captionOpenIsGarbled('Esta semana A la mañana fuerte el sale menos en Café Aroma: te contamos por qué', 'Café Aroma') === true);
check('checklist ES ítem 41 presente', JSON.stringify(style).includes('SALE-MENOS-SIN-DESCUENTO') || String(style.CAPTION_CHECKLIST || '').includes('SALE-MENOS-SIN-DESCUENTO'));
console.log(`\n${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
