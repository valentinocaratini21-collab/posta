// Suite JULI v1566 — STORY-GATE (fixture real 938)
// La puerta angosta de stories: fórmulas de apertura, empalme y frases
// quemadas también en stories; la vara de posteo NO se aplica a stories.
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }

// 1. Fixture real 938 (cuenta 12, story publicada 18/12): rechazada
{
  const r = gen.storyCaptionPasses('¿cuántas veces te pasó de ver…', { business: 'Posty. ', lang: 'es' });
  ok('938 real rechazada por APERTURA-CUANTAS-VECES', r.ok === false && /cuantas veces/i.test(r.reason.normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
}
// 2. Variante histórica 588
{
  const r = gen.storyCaptionPasses('¿cuántas veces te pasó…', { business: 'Posty. ', lang: 'es' });
  ok('588 variante rechazada', r.ok === false);
}
// 3. Controles sanos ES (reposts reales del día)
for (const [id, cap] of [[941, 'Tu community manager, todos los días.'], [934, 'Así se llena tu mes.'], [909, 'Tu semana lista.'], [891, 'Así se ve tu producto.']]) {
  const r = gen.storyCaptionPasses(cap, { business: 'Posty. ', lang: 'es' });
  ok(`control ES ${id} pasa`, r.ok === true);
}
// 4. Controles sanos EN
for (const [id, cap] of [[942, 'One simple price.'], [910, 'Your week, ready.'], [892, 'Your product, exactly as it is.']]) {
  const r = gen.storyCaptionPasses(cap, { business: 'Posty', lang: 'en' });
  ok(`control EN ${id} pasa`, r.ok === true);
}
// 5. Espejo EN de la fórmula
{
  const r = gen.storyCaptionPasses('How many times have you seen an empty feed…', { business: 'Posty', lang: 'en' });
  ok('espejo EN rechazado', r.ok === false);
}
// 6. Apertura «momento» en story
{
  const r = gen.storyCaptionPasses('Ese momento en el que no sabés qué postear…', { business: 'Posty. ', lang: 'es' });
  ok('apertura momento rechazada', r.ok === false && /APERTURA-MOMENTO/.test(r.reason));
}
// 7. Empalme en story ES (palabra colgante)
{
  const r = gen.storyCaptionPasses('Tu producto de', { business: 'Posty. ', lang: 'es' });
  ok('empalme story rechazado', r.ok === false);
}
// 7b. Fragmento cortado (id real 747)
{
  const r = gen.storyCaptionPasses('Ninguno de estos 8 negocios nos', { business: 'Posty. ', lang: 'es' });
  ok('747 fragmento cortado rechazado', r.ok === false && /fragmento cortado/.test(r.reason));
  const r2 = gen.storyCaptionPasses('This is how your month fills', { business: 'Posty', lang: 'en' });
  ok('936 EN sin puntuación pero completa pasa', r2.ok === true);
}
// 8. Story vacía pasa (sin texto no hay copy que lintear)
ok('story vacía pasa', gen.storyCaptionPasses('', { lang: 'es' }).ok === true);
// 9. La vara de posteo NO se filtró: caption corto sano que captionPasses rechaza por corto pasa la puerta de story
{
  const short = 'Mirá el último post';
  ok('story corta sana pasa (sin vara de posteo)', gen.storyCaptionPasses(short, { business: 'Posty. ', lang: 'es' }).ok === true);
  ok('captionPasses sigue rechazando ese corto como posteo', gen.captionPasses(short, { business: 'Posty. ' }).ok === false);
}
// 10. captionPasses de posteos intacta: la fórmula en posteo sigue rechazada y un posteo sano pasa
{
  ok('posteo con fórmula sigue rechazado', gen.captionPasses('¿Cuántas veces te pasó de ver tu Instagram vacío? En Café Aroma te esperan medialunas recién horneadas y café de especialidad para llevar. Pasá por el local y llevate tu combo a solo $4.800.', { business: 'Café Aroma' }).ok === false);
  ok('posteo sano sigue pasando', gen.captionPasses('El primer café del día no se negocia. Pasá por Café Aroma o pedilo por DM y llevá el sabor de especialidad a tu oficina.', { business: 'Café Aroma' }).ok === true);
}
// 11. Ítems de estilo 47 en los dos idiomas
{
  const es = cs.CAPTION_CHECKLIST || cs.CHECKLIST_ES || '';
  const all = JSON.stringify(cs);
  ok('caption-style ES trae ítem 47 STORY-GATE', /47\..*STORY-GATE/.test(all));
  ok('caption-style EN trae ítem 47 STORY-GATE', (all.match(/STORY-GATE/g) || []).length >= 2);
}
// 12. Cableado en server.js: el lint ya no exime stories y llama a storyCaptionPasses
{
  const srv = require('fs').readFileSync('./server.js', 'utf8');
  ok('server importa storyCaptionPasses', /storyCaptionPasses/.test(srv) && /require\('\.\/generator'\)/.test(srv));
  ok('server ya no devuelve ok ciego para stories', !/media_type \|\| ''\) === 'story'\) return \{ ok: true, story: true \};/.test(srv));
  ok('BUILD_ID v1566', /BUILD_ID = '20261105-v1566'/.test(srv));
}
console.log(`\n${pass} ok, ${fail} fail`);
process.exit(fail ? 1 : 0);
