// test-lote-juli-v1563.js — APERTURA-CUANTAS-VECES (Juli, 2026-12-18)
// Fixtures reales: 930/937 (cuenta 150, Café Aroma) y 935 (cuenta 12, casa ES)
// abrieron con «¿Cuántas veces…» en menos de 24 h, en dos cuentas distintas;
// la serie histórica de la fórmula suma 52 ids en el corpus (71/482/485/521/
// 554/580-588/848/493-541…). La puerta rechaza SOLO la apertura; la pregunta
// en el cuerpo y las preguntas concretas de apertura pasan.
const g = require('./generator.js');
let ok = 0, mal = 0;
function t(name, cond) { if (cond) { ok++; console.log('ok', name); } else { mal++; console.log('MAL', name); } }
const c930 = '¿Cuántas veces llegaste a la oficina y el café no era lo que esperabas? Pasá por el local o hacé tu pedido por DM y llevá el sabor de Café Aroma a tu oficina hoy mismo.';
const c935 = '¿Cuántas veces te pasó de ver tu Instagram vacío? 😅\nDejar que tus productos se queden sin brillar no es opción. Con Posty, yo me encargo de postear por vos, todos los días. ¡Comentame y hablemos!';
const c937apertura = '¿Cuántas veces te pasó que llegás a la oficina y el café no es lo que esperabas?';
// 1-3: las aperturas reales de hoy caen por la firma nueva
t('930 cae por APERTURA-CUANTAS-VECES', g.captionPasses(c930, {}).ok === false && /CUANTAS-VECES/.test(g.captionPasses(c930, {}).reason));
t('935 cae por APERTURA-CUANTAS-VECES', g.captionPasses(c935, {}).ok === false && /CUANTAS-VECES/.test(g.captionPasses(c935, {}).reason));
t('apertura 937 cae por APERTURA-CUANTAS-VECES', g.captionPasses(c937apertura + '\n\nEn Café Aroma, las medialunas recién horneadas y el café de especialidad te esperan para llevar a la oficina.\n\nPasá por el local y llevate el tuyo.', {}).ok === false);
// 4: la fórmula en el CUERPO no se toca
t('cuántas veces en el cuerpo pasa', g.captionPasses('El café de la oficina, resuelto.\n\n¿Sabés cuántas veces escuchamos «el café no era lo que esperabas»? Por eso en Café Aroma el café de especialidad sale como tiene que salir, con medialunas recién horneadas.\n\nPasá por el local y llevate el tuyo.', {}).ok === true);
// 5: pregunta concreta de apertura (no la fórmula) pasa
t('pregunta concreta de apertura pasa', g.captionPasses('¿Ya probaste el brunch para dos?\n\nCafé de especialidad, medialunas de la casa y torta del día, para compartir en Palermo.\n\nReservá por mensaje y te lo dejamos listo.', {}).ok === true);
// 6: sin signo de apertura también cae («Cuántas veces te pasó…»)
t('sin ¿ inicial también cae', g.captionPasses('Cuántas veces te pasó de no saber qué postear en tu negocio. Con Posty tu semana sale sola, con tu producto real.\n\nSumate desde el link.', {}).ok === false);
// 7: espejo EN — «How many times have you…» abriendo cae
t('EN how many times cae', g.captionPassesEn('How many times have you stared at an empty Instagram? Posty posts for you every day, with your real product.\nJoin the waitlist from the link.', {}).ok === false && /HOW-MANY-TIMES/.test(g.captionPassesEn('How many times have you stared at an empty Instagram? Posty posts for you every day, with your real product.\nJoin the waitlist from the link.', {}).reason));
// 8: EN en el cuerpo pasa
t('EN how many times en el cuerpo pasa', g.captionPassesEn('Your Instagram, posting every day.\n\nYou know how many times owners tell us they had no idea what to post? That is exactly what Posty takes off your plate, with your real product.\nJoin the waitlist from the link.', {}).ok === true);
// 9: controles de la casa de hoy siguen pasando (932 ES / 933 EN)
t('932 pasa', g.captionPasses('Tu community manager, todos los días. Tu Instagram posteando a diario, con tu producto real, sin que tengas que pensar qué subir.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.', {}).ok === true);
t('933 EN pasa', g.captionPassesEn('One simple price. Posty is US$199 per month, founder price: your Instagram posting every day, with your real product, without you having to think about what to post.\n🚀 We launch on February 1. Join the waitlist from the link.', {}).ok === true);
// 10: reescritura sugerida del 930 pasa (apertura con dato concreto)
t('reescritura 930 pasa', g.captionPasses('El café de especialidad y las medialunas recién horneadas, listos para llevar a tu oficina.\n\nEn Café Aroma te lo dejamos armado a la mañana, para que llegues con el desayuno resuelto.\n\nPasá por el local o pedilo por DM.', {}).ok === true);
console.log(`\n${ok} ok · ${mal} mal`);
process.exit(mal ? 1 : 0);
