'use strict';
/* test-caption-body-gate.js — CUERPO-M79 (Juli, 2026-10-19): el gate de
 * cuerpo en captionPasses + el control de repetición intra-semana.
 * Casos reales de producción:
 *  - id 407 (2026-10-18): "El día de mamá se merece lo mejor. ¿Sabías
 *    que con Posty…" pasó TODOS los gates de su día.
 *  - id 113 (scheduled): "¿Sabías que un community manager humano te
 *    puede salir $300.000 al mes?…" — la muletilla como apertura.
 *  - id 423 (cuenta 3, 2026-10-19): "La madera que hace la diferencia".
 *  - Semana 2026-10-19 cuenta 12: ids 407/408/409/414 abrieron con el
 *    mismo dispositivo "¿Cuántas veces te pasó/agarró…?".
 * Corre con: node test-caption-body-gate.js  (sin red, sin IA paga). */
const assert = require('assert');
const gen = require('./generator');

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed++; console.log('  ✓', name); }
  catch (e) { failed++; console.log('  ×', name, '—', e.message); }
};
const IN = { business: 'Posty', dna: null };

console.log('== (a) Muletilla de cuerpo: ¿sabías que como apertura de oración ==');
ok('id 113 real: sabías-que abriendo el caption se rechaza', () => {
  const cap = '¿Sabías que un community manager humano te puede salir $300.000 al mes? 😱\n\nCon Posty tenés tu semana armada por mucho menos: escribinos por DM.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/sabías que|muletilla de cuerpo/i.test(chk.reason), chk.reason);
});
ok('id 407 real: sabías-que abriendo la SEGUNDA oración se rechaza', () => {
  const cap = 'Otra semana sin publicar es otra semana en la que vende tu competencia directa.\n\n¿Sabías que con Posty tu semana sale armada hoy? Escribinos por DM y la dejamos lista.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/muletilla de cuerpo/i.test(chk.reason), chk.reason);
});
ok('control: sabías-que subordinado (no abre oración) NO se rechaza por este gate', () => {
  const cap = 'Maru repite lo que le dijo una clienta ayer: que no sabías que había combos nuevos para la semana.\n\nPasá por el local hoy y llevate el tuyo calentito.';
  const chk = gen.captionPasses(cap, { business: 'Dietética Maru', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (b) Vacío: superlativo sin dato + frase quemada ==');
ok('id 407 real: "se merece lo mejor" sin dato se rechaza', () => {
  const cap = 'El día de mamá se merece lo mejor, sin vueltas ni frases hechas de folleto.\n\nPasá por el local hoy y elegí el regalo con tiempo.';
  const chk = gen.captionPasses(cap, { business: 'Regalería Luz', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/superlativo vacío/i.test(chk.reason), chk.reason);
});
ok('id 423 real: "hace la diferencia" se rechaza', () => {
  const cap = 'La madera que hace la diferencia en cada mueble que sale del taller.\n\nPasá por el local hoy y mirá los modelos nuevos en persona.';
  const chk = gen.captionPasses(cap, { business: 'De otro tiempo', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/hace la diferencia/i.test(chk.reason), chk.reason);
});
ok('control: superlativo CON dato concreto pasa', () => {
  const cap = 'El mejor regalo para mamá sale $12.500 y lo armamos hoy mismo en el local, con moño y tarjeta.\n\nPasá por el local hoy y reservá el tuyo.';
  const chk = gen.captionPasses(cap, { business: 'Regalería Luz', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (c) Repetición intra-semana del dispositivo de apertura ==');
const PREV_CUANTAS = '¿Cuántas veces te pasó que te quedaste sin ideas para tu Instagram? 🤔\n\nCon Posty eso no pasa más: escribinos por DM.';
const OTRO_CUANTAS = '¿Cuántas veces te agarró una fecha importante sin nada preparado? 🎃\n\nCon Posty no pasa más: escribinos por DM y armamos tu semana.';
ok('sin anterior, el "¿cuántas veces…" AHORA cae por APERTURA-CUANTAS-VECES (v1563, 2026-12-18: la fórmula pasó a prohibida en sí — ids 930/935/937 en 24 h, dos cuentas)', () => {
  const chk = gen.captionPasses(OTRO_CUANTAS, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/CUANTAS-VECES/i.test(chk.reason), chk.reason);
});
ok('con un anterior de la misma semana con el mismo dispositivo, se rechaza', () => {
  const chk = gen.captionPasses(OTRO_CUANTAS, { ...IN, prevCaptions: [PREV_CUANTAS] });
  assert.strictEqual(chk.ok, false);
  assert.ok(/misma semana|intra/i.test(chk.reason), chk.reason);
});
ok('control intra-semana: apertura distinta con el mismo anterior pasa', () => {
  const cap = 'El freno de mano es tuyo: vos decidís qué sale y qué no en tu cuenta, siempre.\n\nEscribinos por DM y te mostramos cómo queda tu semana.';
  const chk = gen.captionPasses(cap, { ...IN, prevCaptions: [PREV_CUANTAS] });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: caption limpio de referencia sigue pasando (sin regresión)', () => {
  const cap = 'El pan de masa madre sale del horno a las 8 en punto.\n\nHarina, agua, sal y 18 horas de fermentación. Nada más.\n\nPasá por el local hoy y llevate el tuyo calentito.';
  const chk = gen.captionPasses(cap, { business: 'Panadería La Espiga', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});


console.log('== (d) Tuteo inequívoco (CUERPO-57, M82 — id 413 real) ==');
ok('id 413 original: "¿Te imaginas…?" se rechaza por tuteo', () => {
  const cap = '¿Te imaginas que tu Instagram brille en Halloween? 🎃\n\nCon Posty tu semana sale armada hoy con tus fotos: escribinos por DM.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/tuteo/i.test(chk.reason), chk.reason);
});
ok('variantes: te quieres / te tienes / te puedes también se rechazan', () => {
  for (const frag of ['te quieres quedar sin publicar otra semana', 'te tienes que encargar de todo el Instagram', 'te puedes perder la fecha que más vende']) {
    const cap = `Si ${frag}, el problema no es tu negocio: es el tiempo.\n\nEscribinos por DM y armamos tu semana con tus fotos.`;
    const chk = gen.captionPasses(cap, IN);
    assert.strictEqual(chk.ok, false, frag);
    assert.ok(/tuteo/i.test(chk.reason), chk.reason);
  }
});
ok('control voseo: "¿Te imaginás…?" pasa', () => {
  const cap = '¿Te imaginás que tu Instagram brille en Halloween? 🎃\n\nCon Posty tu semana sale armada hoy con tus fotos: escribinos por DM.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control cita: "te quiero / te puedo mostrar" NO es tuteo y pasa', () => {
  const cap = 'Te quiero mostrar cómo queda tu semana armada con tus fotos y tus colores, y te puedo armar la primera hoy.\n\nEscribinos por DM y la ves.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (e) Dispositivo repetido FUERA de la apertura (CUERPO-57 — id 418 real) ==');
const CAP_418 = 'Nuestras mesas terminan siendo el centro de la casa 🏡\n\n¿Cuántas veces te pasó que entrás a una casa y ves una mesa que te enamora?\n\nPasá por el local hoy y mirá las mesas nuevas en persona.'; // formato REAL del id 418: la fórmula vive en su propio bloque (con las dos oraciones en una línea, el lint de empalmes la frena antes, por otra puerta)
ok('id 418: la familia ya usada en la semana no reaparece como segunda oración', () => {
  const chk = gen.captionPasses(CAP_418, { business: 'De otro tiempo', dna: null, prevCaptions: [PREV_CUANTAS] });
  assert.strictEqual(chk.ok, false);
  assert.ok(/fuera de la apertura/i.test(chk.reason), chk.reason);
});
ok('control: la misma segunda oración SIN uso previo en la semana pasa', () => {
  const chk = gen.captionPasses(CAP_418, { business: 'De otro tiempo', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (f) Lenguaje corporativo: "potenciar" (CUERPO-CORP, M90 — id 114 real) ==');
ok('id 114 real: "¿Te gustaría potenciar tu mejor posteo…?" se rechaza', () => {
  const cap = '¿Te gustaría potenciar tu mejor posteo y llegar a más personas? 🚀\n\nCon Posty identifico el posteo que más rindió y te propongo empujarlo con pauta, con el tope que vos fijás.\n\nEscribinos por DM y lo vemos juntos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/corporativo|potenciar/i.test(chk.reason), chk.reason);
});
ok('variante imperativa: "Potenciá tu cuenta…" también se rechaza', () => {
  const cap = 'Potenciá tu cuenta esta semana y llegá a más clientes con el posteo que ya te rindió en el local.\n\nEscribinos por DM y te mostramos cuál es.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/corporativo|potenciar/i.test(chk.reason), chk.reason);
});
ok('control sustantivo legítimo: "la potencia del motor" NO es el verbo de folleto y pasa', () => {
  const cap = 'La potencia se mide en el banco de pruebas, no de oído: este motor quedó en 180 caballos reales después del service completo.\n\nPasá por el local hoy y dejá tu turno reservado.';
  const chk = gen.captionPasses(cap, { business: 'Taller Mecánico Sur', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: la versión concreta del 114 (sin "potenciar") pasa', () => {
  const cap = '¿Querés que tu mejor posteo lo vea más gente esta semana? 🚀\n\nCon Posty identifico el posteo que más rindió y te propongo empujarlo con pauta, con el tope que vos fijás.\n\nEscribinos por DM y lo vemos juntos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (g) Binomio vacío de folleto (CUERPO-BINOMIO — id 422 real) ==');
ok('id 422 real: "elegancia y funcionalidad" se rechaza', () => {
  const cap = 'Nuevos muebles de oficina que combinan elegancia y funcionalidad. 🪑✨\n\nTransformá tu espacio de trabajo con escritorios a medida, en la madera que elijas.\n\nPasá por el taller y lo dibujamos sobre tus medidas.';
  const chk = gen.captionPasses(cap, { business: 'De otro tiempo', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/binomio/i.test(chk.reason), chk.reason);
});
ok('variante: "calidad y diseño" también se rechaza', () => {
  const cap = 'Trabajamos con calidad y diseño en cada mueble que sale del taller, uno por uno y a medida.\n\nPasá por el local y mirá los últimos terminados en persona.';
  const chk = gen.captionPasses(cap, { business: 'De otro tiempo', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/binomio/i.test(chk.reason), chk.reason);
});
ok('control par concreto: "mesas y sillas" NO es binomio vacío y pasa', () => {
  const cap = 'Salieron las mesas y sillas nuevas del taller: roble macizo, patas reforzadas y listas para entregar esta semana.\n\nPasá por el local y probá la altura en persona.';
  const chk = gen.captionPasses(cap, { business: 'De otro tiempo', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: la versión concreta del 422 (material + medida) pasa', () => {
  const cap = 'Nuevos escritorios de oficina: tapa de roble macizo de 4 cm y cajonera que se hace a tu medida. 🪑\n\nPasá por el taller y lo dibujamos sobre tus medidas.';
  const chk = gen.captionPasses(cap, { business: 'De otro tiempo', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (h) Lista truncada (LISTA-TRUNCADA — ids 449/436 reales, 2026-10-24) ==');
ok('id 449 reconstruido con CTA: cierra con «3.» vacío y se rechaza', () => {
  const cap = '¿Qué posteo hoy? 🤔\nSi querés que tu negocio brille en Instagram, seguí estas ideas. 1. Un posteo mostrando tu producto estrella. 2. Una historia detrás de tu negocio. 3.\nEscribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/lista truncada/i.test(chk.reason), chk.reason);
});
ok('id 436 reconstruido: anuncia «los 3 errores…: 1.» y salta al CTA — se rechaza', () => {
  const cap = 'El secreto está en un buen servicio.\nTe comparto los 3 errores más comunes al elegir un servicio: 1.\nReservá tu lugar en Gesty hoy mismo. Escribime por DM.';
  const chk = gen.captionPasses(cap, { business: 'Gesty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/lista truncada/i.test(chk.reason), chk.reason);
});
ok('ítem vacío a mitad de caption (salto de línea tras «2.») se rechaza', () => {
  const cap = 'Tres ideas para tu semana 📅\n1. Mostrá tu producto estrella.\n2.\nEscribime por DM y lo armamos juntos esta semana.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/lista truncada/i.test(chk.reason), chk.reason);
});
ok('control: lista COMPLETA con los 3 ítems escritos pasa', () => {
  const cap = 'Tres ideas para tu semana 📅\n1. Mostrá tu producto estrella. 2. Contá cómo trabajás. 3. Cerrá con una promo real.\nEscribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: precio con decimales «$12.500» no es ítem truncado y pasa', () => {
  const cap = 'Salió la docena de medialunas a $12.500 para retirar hoy por el local, recién horneadas como siempre.\n\nPasá por el local hoy y llevate la tuya calentita.';
  const chk = gen.captionPasses(cap, { business: 'Lo de Marta', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('id 448 real pasa por la puerta vía lint (g): empalme h11 sin puntuación', () => {
  const cap = 'Lo que nos dijo una clienta después de probar Unite a nuestra comunidad de negocios en Posty.\n\n¿Te imaginás tener un Instagram activo sin mover un dedo? Escribime por DM y contame qué te gustaría lograr.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/empalm/i.test(chk.reason), chk.reason);
});

console.log('== (i) Empalme fórmula + imperativo tras preposición (LINT v6 — id 454 real, 2026-10-25) ==');
ok('id 454 real pasa por la puerta vía lint (h): «cometen con Organizá…» se rechaza', () => {
  const cap = 'El error que casi todos cometen con Organizá tu agenda como un pro (y cómo lo evitamos en Gesty)\n\n¿Cuántas veces te pasó que te perdés entre reuniones y tareas pendientes? 😅\nTener una agenda organizada es clave. Escribime por DM y empezamos.';
  const chk = gen.captionPasses(cap, { business: 'Gesty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/empalm/i.test(chk.reason), chk.reason);
});

console.log('== (j) Tic frontado "A la mañana fuerte" (cuenta 84, ids 506/508/480, 2026-10-25) ==');
ok('id 508 real: "A la mañana fuerte…" se rechaza por frase quemada', () => {
  const cap = 'A la mañana fuerte, el café con leche sale con medialunas recién horneadas. Pasá por el local hoy y probalo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/a la mañana fuerte|frase quemada/i.test(chk.reason), chk.reason);
});
ok('id 506 variante: "A la mañana fuerte elige…" se rechaza igual', () => {
  const cap = 'A la mañana fuerte el café con leche es un clásico de la casa. Pasá por el local hoy y llevate el tuyo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/a la mañana fuerte|frase quemada/i.test(chk.reason), chk.reason);
});
ok('control: "Para arrancar bien la mañana…" en orden natural pasa', () => {
  const cap = 'Para arrancar bien la mañana, el café con leche sale con medialunas recién horneadas. Pasá por el local hoy y probalo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (k) Lista anunciada incompleta (LISTA-ANUNCIADA-INCOMPLETA — id 520 real, 2026-10-25) ==');
ok('id 520 real: anuncia «3 tips» y entrega un solo «1️⃣» — se rechaza', () => {
  const cap = 'Aquí te paso 3 tips para tus hashtags: 1️⃣ No abuses de los hashtags genéricos, usá los de tu rubro.\n\nEscribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/lista anunciada incompleta/i.test(chk.reason), chk.reason);
});
ok('variante: anuncia 3 tips y entrega 2 numerados — se rechaza', () => {
  const cap = 'Acá van 3 tips para tus hashtags: 1. Usá 5 a 10 relevantes, no más. 2. Mezclá tu marca con tu rubro.\n\nEscribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/lista anunciada incompleta/i.test(chk.reason), chk.reason);
});
ok('control: la versión corregida del 520 con los 3 ítems pasa', () => {
  // En bloques como un caption real: la primera línea del caption y la
  // de cada bloque quedan bajo el tope de 26 palabras del lint.
  const cap = 'Acá van 3 tips para tus hashtags:\n\n1. Usá 5 a 10 relevantes, no más. 2. Mezclá tu marca con tu rubro. 3. No repitas siempre los mismos.\n\nEscribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «3 tips» en prosa sin numerar no se castiga', () => {
  const cap = 'Te paso 3 tips para tus hashtags:\n\nUsá pocos y relevantes, mezclá tu marca con tu rubro y no repitas siempre los mismos.\n\nEscribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: un único ítem numerado SIN anuncio numérico pasa', () => {
  const cap = 'Una idea para tu semana: 1. Mostrá tu producto estrella en uso real. Escribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (l) Peninsular: «elige» abriendo oración y «aquí te/les/va» (ids 505/520 reales, 2026-10-25) ==');
ok('id 505 real: «Elige entre nuestras opciones…» se rechaza por peninsular', () => {
  const cap = 'Elige entre nuestras opciones y llevate la que más te guste, hecha en el local. Pasá por el local hoy y elegí la tuya.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/peninsular/i.test(chk.reason), chk.reason);
});
ok('id 520 variante peninsular: «Aquí te paso un tip…» se rechaza por peninsular', () => {
  const cap = 'Aquí te paso un tip para tus hashtags: usá pocos y relevantes, no más. Escribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/peninsular/i.test(chk.reason), chk.reason);
});
ok('id 520 real intacto: «Aquí te paso 3 tips…» sigue cayendo por lista anunciada primero', () => {
  const cap = 'Aquí te paso 3 tips para tus hashtags: 1️⃣ No abuses de los hashtags genéricos, usá los de tu rubro.\n\nEscribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/lista anunciada incompleta/i.test(chk.reason), chk.reason);
});
ok('control: «se elige el grano» (pasiva) pasa', () => {
  const cap = 'En la casa se elige el grano cada mañana y se tuesta en el local. Pasá por el local hoy y probalo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «el cliente elige» (tercera persona con sujeto) pasa', () => {
  const cap = 'El cliente elige su favorito y se lo lleva en el momento, recién hecho. Pasá por el local hoy y pedí el tuyo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «Elegí entre…» (voseo) pasa', () => {
  const cap = 'Elegí entre nuestras opciones y llevate la que más te guste, hecha en el local. Pasá por el local hoy y elegí la tuya.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «Acá te paso un tip…» pasa', () => {
  const cap = 'Acá te paso un tip para tus hashtags: usá pocos y relevantes, no más. Escribime por DM y lo armamos.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (m) Tema-rótulo tras «después de probar» (LINT v7 — id 458 real, 2026-10-25) ==');
ok('id 458 real: «después de probar Testimonio de nuestros usuarios…» se rechaza por empalme', () => {
  const cap = 'Lo que nos dijo una clienta después de probar Testimonio de nuestros usuarios en Gesty. Escribinos por DM y lo armamos.';
  const chk = gen.captionPasses(cap, { business: 'Gesty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/empalmada/i.test(chk.reason), chk.reason);
});
ok('control: tema sustantivo en minúscula tras «después de probar» pasa', () => {
  const cap = 'Lo que nos dijo una clienta después de probar el tratamiento capilar de siempre, y volvió por más. Escribinos por DM.';
  const chk = gen.captionPasses(cap, { business: 'Pelu ADN', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (n) Promesa vacía: «hacerte la vida más fácil» y «sin complicaciones» (ids 516/408/450 reales, 2026-10-25) ==');
ok('id 516 real: «estamos para hacerte la vida más fácil» se rechaza', () => {
  const cap = 'En Gesty, estamos para hacerte la vida más fácil: dejamos presupuestos, facturación y cobranzas al día. Escribinos por DM y empezamos hoy.';
  const chk = gen.captionPasses(cap, { business: 'Gesty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/frase quemada/i.test(chk.reason), chk.reason);
});
ok('id 408 variante: «contenido sin complicaciones» se rechaza', () => {
  const cap = 'Crear contenido sin complicaciones es posible con Posty: tu semana armada con tus fotos y tus colores. Escribinos por DM y lo dejamos andando.';
  const chk = gen.captionPasses(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/frase quemada/i.test(chk.reason), chk.reason);
});
ok('control: la reescritura concreta del 516 pasa', () => {
  const cap = 'En Gesty dejamos presupuestos, facturación y cobranzas al día, sin que muevas un papel. Escribinos por DM y empezamos hoy.';
  const chk = gen.captionPasses(cap, { business: 'Gesty', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «te complicás» sin el «sin» delante NO se rechaza por este gate', () => {
  const cap = 'Si te complicás con la facturación, la dejamos al día por vos esta semana. Escribinos por DM y lo vemos.';
  const chk = gen.captionPasses(cap, { business: 'Gesty', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (o) Nombre con punto final en la ficha (LINT v8 — id 518 real, 2026-10-25) ==');
ok('id 518 real: captionPasses con business "Posty." (ficha) lo rechaza por empalme', () => {
  const cap = 'El ingrediente de Así trabajamos detrás de escena en Posty que casi nadie usa (y nosotros sí, en Posty.)\n\n¿Cómo es un día en Posty? 🤖\nDetrás de cada posteo hay un proceso: yo creo, diseño y publico todo por vos. ¡Sin preocupaciones! Escribime por DM y empecemos a transformar tu Instagram.';
  const chk = gen.captionPasses(cap, { business: 'Posty.', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/empalmada/i.test(chk.reason), chk.reason);
});
ok('control: una sola mención del negocio con business "Posty." pasa', () => {
  const cap = 'El ingrediente que casi nadie usa: mostrar el proceso real de tu negocio. Escribinos por DM y te lo mostramos esta semana.';
  const chk = gen.captionPasses(cap, { business: 'Posty.', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (p) Peninsular con emoji/salto entre signo y palabra (variante del id 505, 2026-11-01) ==');
ok('505-variante: "¿…? 🎂\\nElige entre…" se rechaza por peninsular', () => {
  const cap = '¿Qué torta del día te gustaría probar? 🎂\nElige entre nuestras opciones frescas y bien caseras.\nPasá por el local y probá tu favorita.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/peninsular/i.test(chk.reason), chk.reason);
});
ok('505-variante en línea: "¿…? 🎂 Elige entre…" se rechaza por peninsular', () => {
  const cap = '¿Qué torta del día te gustaría probar? 🎂 Elige entre nuestras opciones frescas y bien caseras.\nPasá por el local y probá tu favorita.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, false);
  assert.ok(/peninsular/i.test(chk.reason), chk.reason);
});
ok('control: "? 🎂 El cliente elige…" pasa (tercera persona con sujeto, emoji no inventa inicio)', () => {
  const cap = '¿Qué blend te gusta más? 🎂\nEl cliente elige su favorito y nosotros lo preparamos en el momento.\nPasá por el local y probá el tuyo.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: "? 🎂 Elegí entre…" pasa (voseo, el emoji no cambia nada)', () => {
  const cap = '¿Qué torta del día te gustaría probar? 🎂\nElegí entre nuestras opciones frescas y bien caseras.\nPasá por el local y probá tu favorita.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: pasiva "se elige" tras emoji pasa', () => {
  const cap = '¿Cómo sale tan rico? 🎂\nEl grano se elige a mano cada mañana para que el café salga perfecto.\nPasá por el local y probalo.';
  const chk = gen.captionPasses(cap, IN);
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (q) Variante femenina del cliché: «no te la podés perder» (id 529 real, 2026-11-01) ==');
ok('id 529 real: «No te la podés perder, ¡es nuestra última creación!» se rechaza por frase quemada', () => {
  const cap = 'La torta del día ya está lista 🍰\nEn Café Aroma no solo servimos café de especialidad, también traemos una delicia distinta cada jornada. No te la podés perder, ¡es nuestra última creación!\nPasá por el local o escribime para saber qué increíble sabor tenemos hoy. Te espero en Palermo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/frase quemada/i.test(chk.reason), chk.reason);
});
ok('variante: «no te la podés perder» en otra oración también se rechaza', () => {
  const cap = 'El brunch del sábado ya está en la mesa.\nNo te la podés perder: medialunas de la casa y café de especialidad para dos.\nReservá tu mesa por DM y venite a probarlo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/frase quemada/i.test(chk.reason), chk.reason);
});
ok('control: la reescritura concreta del 529 pasa (dato en vez de cliché)', () => {
  const cap = 'La torta del día ya está lista 🍰\nEn Café Aroma cada día sale una torta distinta del horno, además del café de especialidad.\nPasá por el local y probá la de hoy antes de que se acabe. Te espero en Palermo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (r) Confesión prefabricada: «Te voy a ser honesto:» (11 reales en 3 cuentas, 2026-10-24/25) ==');
ok('id 512 real: «Te voy a ser honesto: el secreto está en…» se rechaza por frase quemada', () => {
  const cap = '¿Cómo se organiza nuestro stock? 🤔 \nTe voy a ser honesto: el secreto está en los presupuestos bien armados. Todo queda claro y ordenado, y así evitamos sorpresas. Escribinos y comenzá a disfrutar de la tranquilidad que merecés.';
  const chk = gen.captionPasses(cap, { business: 'Gesty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/frase quemada/i.test(chk.reason), chk.reason);
});
ok('id 475 real: «Te voy a ser honesto: en Café Aroma, cada taza…» se rechaza por frase quemada', () => {
  const cap = '¿Cuál es tu café favorito? ☕\nTe voy a ser honesto: en Café Aroma, cada taza cuenta una historia. Desde el intenso café con leche a $4.800 hasta el suave cappuccino a $5.200, cada sorbo es una experiencia única.\nPasá por nuestro local y contanos cuál es tu elección. Siempre estamos listos para una buena charla de café.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/frase quemada/i.test(chk.reason), chk.reason);
});
ok('variante femenina: «Te voy a ser honesta:» también se rechaza', () => {
  const cap = '¿Cómo se organiza nuestro stock? 🤔\nTe voy a ser honesta: el secreto está en los presupuestos bien armados. Todo queda claro y ordenado.\nEscribinos por DM y lo dejamos al día.';
  const chk = gen.captionPasses(cap, { business: 'Gesty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/frase quemada/i.test(chk.reason), chk.reason);
});
ok('control: la reescritura del 512 sin el preámbulo pasa', () => {
  const cap = '¿Cómo se organiza nuestro stock? 🤔\nEl secreto está en los presupuestos bien armados. Todo queda claro y ordenado, y así evitamos sorpresas.\nEscribinos y empezá a disfrutar de la tranquilidad que merecés.';
  const chk = gen.captionPasses(cap, { business: 'Gesty', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «honesto» fuera del dispositivo (precio honesto) NO se rechaza por este gate', () => {
  const cap = 'El brunch del sábado ya está en la mesa.\nPrecios honestos, sin sorpresas: brunch para dos a $24.000.\nReservá tu mesa por DM y venite a probarlo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (s) Peninsular: «deja» abriendo oración (id 554 real, 2026-11-05) ==');
ok('id 554 real: «Deja de preocuparte…» se rechaza por peninsular', () => {
  const cap = 'Postear todos los días no debería sacarte tiempo. 🤔\nDeja de preocuparte y dejame hacerlo por vos. \nProbá gratis por 3 días y armemos juntos un feed que brille. Mandame un DM y empecemos.';
  const chk = gen.captionPasses(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/peninsular/i.test(chk.reason), chk.reason);
});
ok('variante: «Deja» tras punto + emoji también se rechaza', () => {
  const cap = 'Tu feed, listo todos los días. 🤔\nEl feed no se arma solo. 🎂\nDeja que Posty lo haga por vos: diseños, textos y hashtags con tu estilo.\nMandame un DM y arrancamos hoy.';
  const chk = gen.captionPasses(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/peninsular/i.test(chk.reason), chk.reason);
});
ok('variante: «Deja» abriendo el caption también se rechaza', () => {
  const cap = 'Deja que Posty se encargue de tu Instagram: diseños, textos y hashtags con tu estilo.\nProbá gratis por 3 días y empezá a publicar todos los días.\nMandame un DM y arrancamos hoy.';
  const chk = gen.captionPasses(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/peninsular/i.test(chk.reason), chk.reason);
});
ok('control: la reescritura del 554 con «Dejá» pasa', () => {
  const cap = 'Postear todos los días no debería sacarte tiempo. 🤔\nDejá de preocuparte y dejame hacerlo por vos.\nProbá gratis por 3 días y armemos juntos un feed que brille. Mandame un DM y arrancamos hoy.';
  const chk = gen.captionPasses(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «me deja tranquilo» (tercera persona con complemento) pasa', () => {
  const cap = 'El café de la casa me deja tranquilo cada mañana: grano fresco y leche cremosa.\nPasá por el local hoy y probalo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «eso deja…» (tercera persona con sujeto) pasa', () => {
  const cap = 'Lo que sale del horno deja el local con un aroma increíble cada mañana.\nPasá por Palermo y probá las medialunas.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «Dejá que Posty…» abriendo el caption pasa (voseo con acento, no peninsular)', () => {
  const cap = 'Dejá que Posty se encargue de tu Instagram: diseños, textos y hashtags con tu estilo.\nProbá gratis por 3 días y empezá a publicar todos los días.\nMandame un DM y arrancamos hoy.';
  const chk = gen.captionPasses(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (t) Filtración del fundamento: rótulos del brief en el caption (id 555 real, 2026-11-06) ==');
ok('id 555 real: el bloque del fundamento pegado se rechaza', () => {
  const cap = 'Nuevo blend de la casa ☕\n\nTostado esta semana, de origen único.\n\nPasá por el local y probalo hoy\nTal como pediste: Producto literal (escrito por el dueño): Café de especialidad Objetivo del posteo: compras Voz: cercano Precios en posteos: sí Dónde lo encu…';
  const chk = gen.captionPasses(cap, { business: 'Café de Prueba Bamboo', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/filtraci/i.test(chk.reason), chk.reason);
});
ok('variante: solo «Objetivo del posteo» también se rechaza', () => {
  const cap = 'Nuevo blend de la casa ☕\n\nTostado esta semana, de origen único. Objetivo del posteo: compras.\n\nPasá por el local y probalo hoy.';
  const chk = gen.captionPasses(cap, { business: 'Café de Prueba Bamboo', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/filtraci/i.test(chk.reason), chk.reason);
});
ok('control: la reescritura del 555 sin el bloque pasa', () => {
  const cap = 'Nuevo blend de la casa ☕\n\nTostado esta semana, de origen único.\n\nPasá por el local y probalo hoy.';
  const chk = gen.captionPasses(cap, { business: 'Café de Prueba Bamboo', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «producto» suelto no es filtración', () => {
  const cap = 'El producto estrella de la casa es el flat white: leche cremosa y café intenso.\n\nPasá por el local hoy y probalo.';
  const chk = gen.captionPasses(cap, { business: 'Café de Prueba Bamboo', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «el objetivo del día» no es el rótulo del brief', () => {
  const cap = 'El objetivo del día es simple: que pruebes el blend nuevo.\n\nPasá por el local hoy y probalo.';
  const chk = gen.captionPasses(cap, { business: 'Café de Prueba Bamboo', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (u) Solución perfecta: corporativo de folleto (id 848 real, 2026-12-02) ==');
ok('id 848 real: «tenemos la solución perfecta» se rechaza', () => {
  const cap = 'El desayuno, resuelto antes de salir. ⏰\nEn Café Aroma tenemos la solución perfecta: nuestro combo para llevar a las oficinas. Medialunas recién horneadas y un café de especialidad que te despierta el día. \nPedí el tuyo por DM y hacé que tu mañana sea más rica.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/quemada|frase/i.test(chk.reason), chk.reason);
});
ok('variante: «una solución perfecta para vos» también se rechaza', () => {
  const cap = '¿Sin tiempo para el desayuno? ⏰\nTenemos una solución perfecta para vos: el combo para llevar, listo en minutos.\nPedí el tuyo por DM y arrancá el día con medialunas recién horneadas.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, false);
});
ok('control: la reescritura del 848 con el hecho concreto pasa', () => {
  const cap = 'El desayuno, resuelto antes de salir. ⏰\nEn Café Aroma el combo para llevar sale listo en minutos: medialunas recién horneadas y un café de especialidad.\nPedí el tuyo por DM y pasá a buscarlo de camino a la oficina.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: «la solución» suelta, sin «perfecta», no es el cliché', () => {
  const cap = '¿Se te rompió el cierre del local? La solución fue simple: lo cambiamos en el día y seguimos horneando.\nPasá por el local hoy y probá las medialunas recién horneadas.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});


console.log('== (v) Doble nombre al abrir: presentarse dos veces (ids 852/853 reales, 2026-12-03) ==');
ok('id 852 real: «Posty recomienda… Posty mira…» se rechaza por doble nombre', () => {
  const cap = 'Posty recomienda impulsar este posteo. 🚀\nPosty mira tu semana, elige el posteo que más rindió y te lo recomienda. Vos elegís el objetivo — que visiten tu perfil o tu website — y el anuncio sale a buscar negocios como el tuyo, no a cualquiera.\nVos atendé tu negocio. Posty se encarga de todo. 💙\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
  const chk = gen.captionPasses(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/doble nombre/i.test(chk.reason), chk.reason);
});
ok('id 853 real EN: «Posty recommends… Posty looks…» se rechaza por double-name', () => {
  const cap = 'Posty recommends boosting this post. 🚀\nPosty looks at your week, picks your top-performing post and recommends it. You choose the goal — visit your profile or your website — and the ad goes out to businesses like yours, not just anyone.\nYou run your business. Posty takes care of everything. 💙\n🚀 We launch on February 1. Join the waitlist from the link.';
  const chk = gen.captionPassesEn(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/double-name/i.test(chk.reason), chk.reason);
});
ok('variante corta ES: el mismo arranque en un caption corto también se rechaza', () => {
  const cap = 'Café Aroma abre a las 7. Café Aroma tuesta su propio café de especialidad.\n\nPasá por el local hoy y probá el flat white recién hecho.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/doble nombre/i.test(chk.reason), chk.reason);
});
ok('control: la reescritura del 852 (una sola presentación) pasa', () => {
  const cap = 'Posty mira tu semana y te recomienda el posteo que más rindió para impulsar. Vos elegís el objetivo: que visiten tu perfil o tu website.\n\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
  const chk = gen.captionPasses(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: la reescritura del 853 EN (una sola presentación) pasa', () => {
  const cap = 'Posty looks at your week and recommends your top-performing post to boost. You choose the goal: visit your profile or your website.\n\n🚀 We launch on February 1. Join the waitlist from the link.';
  const chk = gen.captionPassesEn(cap, { business: 'Posty', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: repetir un artículo («El combo… El combo…») es ritmo, no doble nombre', () => {
  const cap = 'El combo sale listo en minutos. El combo trae medialunas recién horneadas y café de especialidad.\n\nPedilo por DM y pasá a buscarlo de camino a la oficina.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: el negocio nombrado solo en la segunda oración pasa', () => {
  const cap = '¿Sin tiempo para el desayuno? En Café Aroma el combo para llevar sale listo en minutos, con medialunas recién horneadas.\n\nPedilo por DM y pasá a buscarlo.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log('== (w) Lista anunciada sin ítems (LISTA-ANUNCIADA-SIN-ITEMS — id 856 real, 2026-12-04) ==');
ok('id 856 real: «3 consejos que sirven» sin entregar ninguno se rechaza', () => {
  const cap = '3 consejos que sirven 👇\n\nLos que damos siempre en Hazlo, directo al grano.\n\nGuardá este post 🔖';
  const chk = gen.captionPasses(cap, { business: 'Hazlo', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/sin ítems|SIN-ITEMS/i.test(chk.reason), chk.reason);
});
ok('variante: anuncio de 5 pasos sin ningún paso también se rechaza', () => {
  const cap = '5 pasos para ordenar tu agenda 👇\n\nLo de siempre, contado simple.\n\nEscribinos por DM y te contamos.';
  const chk = gen.captionPasses(cap, { business: 'Hazlo', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/sin ítems|SIN-ITEMS/i.test(chk.reason), chk.reason);
});
ok('control: la reescritura del 856 con los 3 consejos numerados pasa', () => {
  const cap = '3 consejos que sirven 👇\n\n1. Anotá cada partido apenas se confirma.\n2. Avisá el cambio el mismo día.\n3. Cerrá la semana con un recordatorio.\n\nGuardá este post 🔖';
  const chk = gen.captionPasses(cap, { business: 'Hazlo', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: la lista en prosa ordinal («primero…, después…») pasa', () => {
  const cap = '3 consejos que sirven 👇\n\nPrimero anotá cada partido apenas se confirma. Después avisá el cambio el mismo día. Por último, cerrá la semana con un recordatorio.\n\nGuardá este post 🔖';
  const chk = gen.captionPasses(cap, { business: 'Hazlo', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: la enumeración tras dos puntos con comas pasa', () => {
  const cap = '3 claves para vender más: constancia, cercanía y precio justo.\n\nGuardá este post y aplicalas esta semana 🔖';
  const chk = gen.captionPasses(cap, { business: 'Hazlo', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: número sin sustantivo de lista («3 años») no dispara el gate', () => {
  const cap = 'Cumplimos 3 años en el barrio 🎉\n\nGracias a cada cliente que confía en nosotros semana a semana.\n\nPasá a festejar con nosotros: esta semana el café va por la casa.';
  const chk = gen.captionPasses(cap, { business: 'Café Aroma', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

// (x) CTA-TURNO-OBJETO (Juli, 2026-12-05 — ids reales 867/868, cuenta 154):
// «Escribinos y reservá tu turno» es UN CTA de reserva; el conteo viejo
// sumaba escribinos + reserva + turno = 3 y rechazaba ambos captions.
ok('867 real: «escribinos y reservá tu turno» es un solo CTA y pasa', () => {
  const cap = 'La capa llena de recortes no miente: acá se trabaja en serio ✂️\nSentarse en esta silla es confiar. Hernán escucha, mira el pelo y corta con la precisión de 40 años de oficio.\n¿Te toca renovar el look? Escribinos y reservá tu turno 💈';
  const chk = gen.captionPasses(cap, { business: 'Peluquería Hernán', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('868 real: la sonrisa con el mismo cierre de reserva pasa', () => {
  const cap = 'Esa sonrisa no se actúa 😄\nEs el momento exacto en que te mirás al espejo y el corte quedó como lo imaginabas. Para eso trabajamos, todos los días.\n¿Querés salir así de esta silla? Escribinos y reservá tu turno ✂️';
  const chk = gen.captionPasses(cap, { business: 'Peluquería Hernán', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: triple CTA real (comentá + guardá + escribinos) sigue rechazado', () => {
  const cap = 'Nuevo corte en el local ✂️\nVení a probarlo esta semana, quedó increíble.\nComentá tu favorito, guardá el post y escribinos por DM 💈';
  const chk = gen.captionPasses(cap, { business: 'Peluquería Hernán', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/demasiados llamados/i.test(chk.reason), chk.reason);
});
ok('control: reservá + comentá + compartí sigue rechazado (turno no salva el triple)', () => {
  const cap = 'Nuevo corte en el local ✂️\nVení a probarlo esta semana, quedó increíble.\nReservá tu turno, comentá y compartí con tu amigo 💈';
  const chk = gen.captionPasses(cap, { business: 'Peluquería Hernán', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/demasiados llamados/i.test(chk.reason), chk.reason);
});
ok('control: «pedí tu turno» sin verbo de reserva sigue pasando (1 señal)', () => {
  const cap = 'Diciembre se llena rápido 🎄\nAgendá tu turno para brillar en las fiestas: corte, color y nutrición, a medida.\nPedí tu turno por WhatsApp 📲';
  const chk = gen.captionPasses(cap, { business: 'Peluquería Hernán', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: reservá + turno + guardá + comentá sigue rechazado', () => {
  const cap = 'Nuevo corte en el local ✂️\nVení a probarlo esta semana, quedó increíble.\nReservá tu turno, guardá el post y comentá tu favorito 💈';
  const chk = gen.captionPasses(cap, { business: 'Peluquería Hernán', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/demasiados llamados/i.test(chk.reason), chk.reason);
});

// (y) APERTURA-MOMENTO (Juli, 2026-12-06 — ids reales 866/869/870/871,
// cuentas 153/155/157/156): 5 de los 7 captions nuevos de dos días abrieron
// con la fórmula «momento» en cuentas distintas. La puerta rechaza solo la
// APERTURA (primera línea) ese/el/hay + momento(s).
ok('871 real: «Ese momento en el que te mirás…» abriendo se rechaza', () => {
  const cap = 'Ese momento en el que te mirás al espejo y el pelo ya te cambió el día ✨\nColor con luz, ondas con movimiento y ese brillo de recién hecho, en la silla de Gustavo.\n¿Querés el tuyo? Escribinos por WhatsApp y reservá tu momento 📲';
  const chk = gen.captionPasses(cap, { business: 'PELUQUERÍA', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/APERTURA-MOMENTO/i.test(chk.reason), chk.reason);
});
ok('869 real: «Hay momentos chiquitos…» abriendo se rechaza', () => {
  const cap = 'Hay momentos chiquitos que te cambian el día 🌸\nRecién hechas, algo lindo entre las manos y cinco minutos para vos. Porque las manos te acompañan en todo lo que hacés, y que estén lindas es parte del ritual.\nReservá tu momento por mensaje 📲';
  const chk = gen.captionPasses(cap, { business: 'Caro | Cosmetóloga & Manicurista', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/APERTURA-MOMENTO/i.test(chk.reason), chk.reason);
});
ok('870 real: «El momento lindo es este:…» abriendo se rechaza', () => {
  const cap = 'El momento lindo es este: ya te fuiste, y las uñas van con vos a todos lados 💙\nEse azul metalizado se hizo para tus manos, con tus anillos y en tu mundo.\n¿Querés las tuyas así? Pedí tu turno por WhatsApp 📲';
  const chk = gen.captionPasses(cap, { business: 'Uñas', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/APERTURA-MOMENTO/i.test(chk.reason), chk.reason);
});
ok('866 real: «Ese momento en el que salís…» abriendo se rechaza', () => {
  const cap = 'Ese momento en el que salís del estudio y no podés parar de mirarte las manos ✨\nBedazzled nails y la mirada lista: el combo completo, by Cena 💅🏽\nReservá tu momento desde el link de la bio 🤍';
  const chk = gen.captionPasses(cap, { business: 'Bedazzled nails by Cena', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/APERTURA-MOMENTO/i.test(chk.reason), chk.reason);
});
ok('control: 868 real pasa — «momento» en el CUERPO no es la apertura', () => {
  const cap = 'Esa sonrisa no se actúa 😄\nEs el momento exacto en que te mirás al espejo y el corte quedó como lo imaginabas. Para eso trabajamos, todos los días.\n¿Querés salir así de esta silla? Escribinos y reservá tu turno ✂️';
  const chk = gen.captionPasses(cap, { business: 'Peluquería Hernán', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control: reescritura del 871 con dato concreto pasa', () => {
  const cap = 'Color con luz y ondas que se mueven ✨\nAsí sale el color de la silla de Gustavo: con brillo de recién hecho y el movimiento que buscabas.\n¿Querés el tuyo? Escribinos por WhatsApp y reservá tu turno 📲';
  const chk = gen.captionPasses(cap, { business: 'PELUQUERÍA', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

// (z) MOMENT-OPENING-EN (Juli, 2026-12-07 — espejo EN de APERTURA-MOMENTO
// v1535, candidato (e) del 2026-12-06): la traducción literal de la fórmula
// pasaba la puerta EN entera (verificado pre-fix contra HEAD v1535: las
// tres aperturas de abajo daban ok=true). Se rechaza solo la APERTURA
// that/the/this + moment o there is/are + moment(s).
ok('EN 871 traducido: «That moment when you look in the mirror…» se rechaza', () => {
  const cap = 'That moment when you look in the mirror and the color already changed your day ✨\nColor with light, waves with movement and that fresh shine, at Gustavo\'s chair.\nWant yours? DM us and book your spot 📲';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/MOMENT-OPENING-EN/i.test(chk.reason), chk.reason);
});
ok('EN 870 traducido: «The moment is this one:…» se rechaza', () => {
  const cap = 'The moment is this one: you already left, and the nails go with you everywhere 💙\nThat metallic blue was made for your hands, with your rings and in your world.\nWant yours like this? DM us and book your spot 📲';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/MOMENT-OPENING-EN/i.test(chk.reason), chk.reason);
});
ok('EN 869 traducido: «There are little moments…» se rechaza', () => {
  const cap = 'There are little moments that change your day 🌸\nFreshly done, something pretty in your hands and five minutes just for you.\nBook your moment by DM 📲';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/MOMENT-OPENING-EN/i.test(chk.reason), chk.reason);
});
ok('control EN: 868 traducido pasa — «moment» en el CUERPO no es la apertura', () => {
  const cap = 'That smile is not an act 😄\nIt\'s the exact moment you look in the mirror and the cut came out just as you pictured it.\nWant to leave this chair like that? DM us and book your spot ✂️';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control EN: reescritura con dato concreto pasa', () => {
  const cap = 'Color with light and waves that move ✨\nThat is how color leaves Gustavo\'s chair: fresh shine and the movement you wanted.\nWant yours? DM us and book your spot 📲';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control EN: 687 «How about a sweet moment…» NO cae por MOMENT-OPENING (cae por su stock phrase)', () => {
  const cap = 'How about a sweet moment for the holidays?\nOrder online for local delivery or nationwide shipping and share the love with friends and family.\nVisit our website to explore all flavors and get your favorites today!';
  const chk = gen.captionPassesEn(cap, { business: "Jeni's", dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(!/MOMENT-OPENING-EN/i.test(chk.reason), chk.reason);
});

console.log('== (aa) Lista anunciada EN (LIST-ANNOUNCED-EN — espejo de los ids ES 520/856, 2026-12-08) ==');
ok('EN 856 traducido: anuncia 3 tips y entrega CERO — se rechaza', () => {
  const cap = '3 tips that actually work 👇\nThe ones we always give at Hazlo, straight to the point.\nSave this post 🔖';
  const chk = gen.captionPassesEn(cap, { business: 'Hazlo', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/LIST-ANNOUNCED-EN/i.test(chk.reason), chk.reason);
});
ok('EN 520 traducido: anuncia 3 tips y entrega un solo item — se rechaza', () => {
  const cap = 'Here are 3 tips for your hashtags: 1️⃣ Do not overuse generic hashtags, use the ones from your niche.\nDM us and we will set it up together.';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/LIST-ANNOUNCED-EN/i.test(chk.reason), chk.reason);
});
ok('variante EN: anuncia 5 steps y entrega 2 numerados — se rechaza', () => {
  const cap = '5 steps to a better feed:\n1. Show the real product every day. 2. Answer every comment the same day.\nDM us and we will set it up together.';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, false);
  assert.ok(/LIST-ANNOUNCED-EN/i.test(chk.reason), chk.reason);
});
ok('control EN: lista anunciada COMPLETA (3 numerados) pasa', () => {
  const cap = 'Here are 3 tips for your hashtags:\n1. Use 5 to 10 relevant ones, no more. 2. Mix your brand with your niche. 3. Do not repeat the same ones every time.\nDM us and we will set it up together.';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control EN: lista en prosa ordinal (first/second/third) pasa', () => {
  const cap = '3 tips for your feed:\nFirst, show the real product. Second, post every day. Third, answer every comment.\nSave this post 🔖';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control EN: enumeracion con comas tras dos puntos pasa', () => {
  const cap = '3 keys to a feed that sells: consistency, closeness and a fair price.\nDM us and we will set it up together.';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});
ok('control EN: numero suelto sin sustantivo de lista (3 years) no dispara', () => {
  const cap = 'We have been doing this for 3 years now, every single day.\nDM us and we will set it up together.';
  const chk = gen.captionPassesEn(cap, { business: 'Test', dna: null });
  assert.strictEqual(chk.ok, true, chk.reason);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
