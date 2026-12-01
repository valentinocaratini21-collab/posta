// test-lote-juli-v1466.js — TEMA-COLGADO / LINT v15 (Juli, 2026-12-01)
// Id 841 real (cuenta 150, demo de Apple con la ficha de Café Aroma,
// PUBLICADO 2026-11-30 22:00Z): «Esta semana A la mañana fuerte el
// sale menos en Café Aroma: te contamos por qué» — el slot {tema} de
// la fórmula h01 traía un fragmento del fundamento cortado a mitad de
// frase («A la mañana fuerte el para llevar a las oficinas…») que
// termina en el artículo «el» colgado. Pre-fix: hookFits(h01, ese
// tema) = true y captionOpenIsGarbled(apertura) = false; la puerta
// ES lo frenaba solo por la frase quemada que el fragmento arrastra.
// Fix: (1) hookFits rechaza todo tema cuya última palabra sea
// artículo/preposición/conjunción (ES y EN); (2) captionOpenIsGarbled
// firma (m): función colgada inmediatamente antes de «sale menos» /
// «está más barato/a» en la apertura.
const { captionOpenIsGarbled, hookFits, HOOKS } = require('./hooks.js');
const { captionPasses } = require('./generator.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const h01 = HOOKS.find(h => h.id === 'h01');
const h03 = HOOKS.find(h => h.id === 'h03');
const cap841 = 'Esta semana A la mañana fuerte el sale menos en Café Aroma: te contamos por qué\n\n¿A la mañana te cuesta arrancar? ☕️\nTe traemos el combo perfecto para llevar: medialunas frescas + café de especialidad por solo $6.700. Ideal para que empieces la jornada con energía.\nPasá por Café Aroma y llevá el tuyo antes que se acaben. ¡Te esperamos!';

check('841 real: el lint ahora marca la apertura empalmada', captionOpenIsGarbled(cap841, 'Café Aroma') === true);
check('841 real: hookFits rechaza el tema colgado en h01', hookFits(h01, { tema: 'A la mañana fuerte el', negocio: 'Café Aroma', hasPrice: true }) === false);
check('hookFits rechaza tema colgado en otra fórmula (h03, «el brunch de»)', hookFits(h03, { tema: 'el brunch de', negocio: 'Café Aroma', hasPrice: true }) === false);
check('hookFits acepta el tema sano de h01 («la merienda»)', hookFits(h01, { tema: 'la merienda', negocio: 'Café Aroma', hasPrice: true }) === true);
check('hookFits acepta tema completo («el combo para llevar a las oficinas» son 7 palabras y termina en sustantivo)', hookFits(h01, { tema: 'el combo para llevar a las oficinas', negocio: 'Café Aroma', hasPrice: true }) === true);
check('lint: apertura sana de h01 NO se marca («Esta semana la merienda sale menos en Café Aroma: te contamos por qué»)', captionOpenIsGarbled('Esta semana la merienda sale menos en Café Aroma: te contamos por qué', 'Café Aroma') === false);
check('lint: «está más barato» con tema sano NO se marca', captionOpenIsGarbled('Esta semana el brunch está más barato en Café Aroma', 'Café Aroma') === false);
check('841 real: la puerta ES lo sigue rechazando (frase quemada del fragmento)', captionPasses(cap841, {}).ok === false);
console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
