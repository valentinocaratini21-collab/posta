// test-lote-juli-v1511.js — DOBLE-NOMBRE (Juli, 2026-12-03)
// Ids reales 852/853 (cuentas 12/138, programados 2026-12-04):
// «Posty recomienda impulsar este posteo. 🚀 / Posty mira tu semana…»
// y su espejo EN «Posty recommends boosting this post. / Posty looks
// at your week…» — las dos primeras oraciones arrancan con el mismo
// nombre. El lint de empalmes no lo veía (mira solo la primera línea
// y la repetición cruza líneas) y la puerta solo los frenaba por
// largo. Fix: doubleNameOpening en generator.js, chequeado temprano
// por captionPasses y captionPassesEn + caption-style ítems ES 37 /
// EN 38.
const { captionPasses, captionPassesEn, doubleNameOpening } = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const cap852 = 'Posty recomienda impulsar este posteo. 🚀\nPosty mira tu semana, elige el posteo que más rindió y te lo recomienda. Vos elegís el objetivo — que visiten tu perfil o tu website — y el anuncio sale a buscar negocios como el tuyo, no a cualquiera.\nVos atendé tu negocio. Posty se encarga de todo. 💙\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const cap853 = 'Posty recommends boosting this post. 🚀\nPosty looks at your week, picks your top-performing post and recommends it. You choose the goal — visit your profile or your website — and the ad goes out to businesses like yours, not just anyone.\nYou run your business. Posty takes care of everything. 💙\n🚀 We launch on February 1. Join the waitlist from the link.';
check('852 real: doubleNameOpening detecta «Posty»', doubleNameOpening(cap852, 'Posty') === 'Posty');
check('852 real: la puerta ES lo rechaza por doble nombre', /doble nombre/i.test(captionPasses(cap852, { business: 'Posty', dna: null }).reason || ''));
check('853 real: la puerta EN lo rechaza por double-name', /double-name/i.test(captionPassesEn(cap853, { business: 'Posty', dna: null }).reason || ''));
check('reescritura 852 (una sola presentación) pasa', captionPasses('Posty mira tu semana y te recomienda el posteo que más rindió para impulsar. Vos elegís el objetivo: que visiten tu perfil o tu website.\n\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.', { business: 'Posty', dna: null }).ok === true);
check('control artículo repetido («El combo… El combo…») pasa', captionPasses('El combo sale listo en minutos. El combo trae medialunas recién horneadas y café de especialidad.\n\nPedilo por DM y pasá a buscarlo de camino a la oficina.', { business: 'Café Aroma', dna: null }).ok === true);
const checklist = JSON.stringify(style);
check('caption-style ítem ES 37 presente (DOBLE-NOMBRE)', /37\. NO TE PRESENTES DOS VECES/.test(checklist));
check('caption-style ítem EN 38 presente (DOUBLE-NAME)', /38\. DO NOT INTRODUCE YOURSELF TWICE/.test(checklist));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
