// Suite JULI v1568 — PENINSULAR-BUSCA (fixture real 954, cuenta 161)
// El imperativo peninsular «Busca…» abriendo oración se suma a la familia
// PENINSULAR (elige/deja): se matchea sobre el texto CON acentos, así
// «Buscá» (voseo) pasa y la tercera persona con sujeto no abre oración.
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }

const DNA161 = { business: 'La Vita é Bella' };
const CAP954 = '¿Cometiste el error de elegir aceite de oliva por el precio? 🤔\nElegir un aceite de calidad es clave. Busca siempre "Extra Virgen" y asegurate que sea prensado en frío, como el nuestro. Así mantenés los beneficios saludables de las aceitunas y el sabor auténtico de Sicilia. Link en bio.\n\nGuardá este posteo 🔖';
const TAGS954 = '#AceiteDeOliva #Sicilia #ExtraVirgen #Cocinar #LaVitaEBella #PrensadoEnFrio #Saludable';

// 1. Fixture real 954 (cuenta 161, scheduled 27/12): rechazado por PENINSULAR
{
  const r = gen.captionPasses(CAP954, { ...DNA161, hashtags: TAGS954 });
  ok('954 real rechazado', r.ok === false);
  ok('954 motivo PENINSULAR', r.ok === false && /PENINSULAR/.test(r.reason) && /busca/.test(r.reason));
}
// 2. La reescritura con voseo pasa
{
  const fixed = CAP954.replace('Busca siempre', 'Buscá siempre');
  const r = gen.captionPasses(fixed, { ...DNA161, hashtags: TAGS954 });
  ok('954 reescrito con «Buscá» pasa', r.ok === true);
}
// 3. «Busca» abriendo el caption también cae
{
  const r = gen.captionPasses('Busca el regalo ideal para estas fiestas en nuestra tienda: tenemos opciones para todos los gustos y presupuestos, con envío a todo el país. Pedilo por DM.', { business: 'Tienda' });
  ok('busca al inicio del caption rechazado', r.ok === false && /PENINSULAR/.test(r.reason));
}
// 4. Tercera persona con sujeto NO abre oración: pasa la firma (puede caer por otro motivo, no por PENINSULAR)
{
  const r = gen.captionPasses('¿Qué busca el cliente cuando entra a una tienda de aceites? Busca calidad, origen claro y un precio justo por lo que lleva.', { business: 'Tienda' });
  ok('«¿qué busca el cliente?» no cae por PENINSULAR', !(r.ok === false && /PENINSULAR/.test(r.reason)));
}
// 5. Infinitivo «a buscar» no es la firma
{
  const r = gen.captionPasses('Guardalo, porque después lo vas a buscar: ese aceite que probaste una vez y no te lo pudiste sacar de la cabeza.', { business: 'Tienda' });
  ok('infinitivo «vas a buscar» no cae por PENINSULAR', !(r.ok === false && /PENINSULAR/.test(r.reason)));
}
// 6. La familia vieja sigue: «elige» y «deja» abriendo oración caen; «elegí/dejá» pasan la firma
{
  const r1 = gen.captionPasses('Elige entre nuestras opciones de siempre: calidad probada, precio claro y envío a todo el país para tu negocio. Pedilo por DM.', { business: 'Tienda' });
  ok('«elige» sigue rechazado', r1.ok === false && /PENINSULAR/.test(r1.reason));
  const r2 = gen.captionPasses('Elegí entre nuestras opciones de siempre: calidad probada, precio claro y envío a todo el país para tu negocio. Pedilo por DM.', { business: 'Tienda' });
  ok('«elegí» no cae por PENINSULAR', !(r2.ok === false && /PENINSULAR/.test(r2.reason)));
}
// 7. Controles sanos de la tanda La Vita (953/955/959/960) siguen pasando
for (const [id, cap, tags] of [
  [953, 'Uno de cada uno.\nLos seis aceites de la colección: bidones por unidad y botellas en packs de 2, 4, 8 o 12.\nEn la web — link en bio.', '#AceiteDeOliva #ExtraVirgen #LaVitaEBella #Sicilia #ProductosGourmet'],
  [959, 'Para restaurantes y almacenes: las botellas vienen en packs de 2, 4, 8 o 12.\nLa de 900 ml, pack ×12: $252.000. Pedidos en la web — link en bio.', '#AceiteDeOliva #LaVitaEBella #Sicilia #ExtraVirgen #CocinaSana'],
]) {
  const r = gen.captionPasses(cap, { ...DNA161, hashtags: tags });
  ok(`control sano ${id} pasa`, r.ok === true);
}
// 8. caption-style trae el ítem 48 ES
{
  const items = JSON.stringify(cs);
  ok('caption-style ítem 48 PENINSULAR-BUSCA presente', /PENINSULAR-BUSCA/.test(items) && /954/.test(items));
}

console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
