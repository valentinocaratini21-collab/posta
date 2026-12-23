// Suite JULI v1569 — GRITO-SIGLAS (fixture real 958, cuenta 161)
// «CABA» es la sigla geográfica de la Ciudad Autónoma de Buenos Aires,
// no énfasis en mayúsculas: el caption de envíos de La Vita caía por
// «grito: "CABA"» en el lint al programar (actividad 2026-12-22).
// Se permite en ES y EN; el énfasis en mayúsculas sigue siendo grito.
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }

const DNA161 = { business: 'La Vita é Bella', dna: { servicios: 'Envíos a todo el país, calculados por provincia en la web' } };
const CAP958 = 'Llegamos a todo el país. El envío se calcula en la web según tu provincia:\nZona 1 · $24.000 — CABA, Buenos Aires, Santa Fe, Córdoba, Entre Ríos y La Pampa.\nZona 2 · $29.000 — Mendoza, San Juan, San Luis, La Rioja, Catamarca, Tucumán, Santiago del Estero, Neuquén, Río Negro, Chaco, Corrientes, Formosa y Misiones.\nZona 3 · $34.500 — Chubut, Santa Cruz, Tierra del Fuego, Salta y Jujuy.\nLink en bio.';
const CAP958_CORTA = 'Envíos a todo el país, calculados en la web según tu provincia.\nZona 1 · $24.000: CABA y Buenos Aires. Zona 2 · $29.000: Mendoza y San Juan.\nLink en bio.';

// 1. Fixture real 958: ya NO cae por grito/CABA (puede caer por largo, que es otro motivo real)
{
  const r = gen.captionPasses(CAP958, { ...DNA161 });
  ok('958 real no cae por grito', !(r.ok === false && /grito/i.test(r.reason)));
  ok('958 real no nombra CABA como grito', !(r.ok === false && /CABA/.test(r.reason)));
}
// 2. La versión corta del mismo caption de envíos pasa entera
{
  const r = gen.captionPasses(CAP958_CORTA, { ...DNA161 });
  ok('958 corta con CABA pasa', r.ok === true);
}
// 3. El énfasis en mayúsculas sigue siendo grito
{
  const r = gen.captionPasses('Tus aceites, con SUS beneficios reales: extra virgen, prensado en frío y el sabor auténtico de Sicilia en cada botella. Link en bio.', { ...DNA161 });
  ok('«SUS» en mayúsculas sigue rechazado por grito', r.ok === false && /grito/i.test(r.reason));
}
// 4. Otra palabra común en mayúsculas sigue cayendo (CABA no abre la puerta a todo)
{
  const r = gen.captionPasses('Esta semana el aceite siciliano llega con OFERTA para tu negocio: pedilo en la web y te lo mandamos a tu provincia. Link en bio.', { ...DNA161 });
  ok('«OFERTA» en mayúsculas sigue rechazado por grito', r.ok === false && /grito/i.test(r.reason));
}
// 5. Espejo EN: CABA pasa el chequeo de mayúsculas
{
  const r = gen.captionPassesEn('Shipping across the country, priced on our website by province.\nZone 1 · $24.000: CABA and Buenos Aires. Zone 2 · $29.000: Mendoza and San Juan.\nLink in bio.', { business: 'La Vita é Bella' });
  ok('EN con CABA no cae por shouting', !(r.ok === false && /shouting/i.test(r.reason)));
}
// 6. Espejo EN: el énfasis sigue siendo shouting
{
  const r = gen.captionPassesEn('Your oils with THEIR real benefits: extra virgin, cold pressed and the authentic taste of Sicily in every single bottle you open. Link in bio.', { business: 'La Vita é Bella' });
  ok('EN «THEIR» en mayúsculas sigue rechazado', r.ok === false && /shouting/i.test(r.reason));
}
// 7. Regresión PENINSULAR-BUSCA (v1568): el 954/967 sigue cayendo por «Busca»
{
  const cap = '¿Cometiste el error de elegir aceite de oliva por el precio? 🤔\nElegir un aceite de calidad es clave. Busca siempre "Extra Virgen" y asegurate que sea prensado en frío, como el nuestro. Así mantenés los beneficios saludables de las aceitunas y el sabor auténtico de Sicilia. Link en bio.\n\nGuardá este posteo 🔖';
  const r = gen.captionPasses(cap, { ...DNA161 });
  ok('954/967 sigue rechazado por PENINSULAR', r.ok === false && /PENINSULAR/.test(r.reason));
}
// 8. caption-style trae los ítems nuevos ES 49 / EN 48
{
  const items = JSON.stringify(cs);
  ok('caption-style ítem 49 GRITO-SIGLAS presente', /GRITO-SIGLAS/.test(items) && /958/.test(items));
}

console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
