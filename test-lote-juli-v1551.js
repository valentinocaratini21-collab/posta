// test-lote-juli-v1551.js — TESTIMONIO-SIN-CITA / TESTIMONIAL-WITHOUT-QUOTE (Juli, 2026-12-13)
// «Lo que nos dijo una clienta después de probar Aceite siciliano en
// La Vita é Bella» (id real 893, cuenta 161 La Vita, programado
// 2026-12-14 00:00Z): anuncia un testimonio y el cuerpo no trae
// ninguna cita ni nombre. La puerta lo rechazaba solo por largo
// (379 > 320); acortado a largo válido pasaba entero (ok=true
// verificado contra HEAD v1550), igual que su espejo EN. Fix: guarda
// en captionPasses/captionPassesEn (anuncio de testimonio sin comillas
// en todo el caption = rechazo) + caption-style ES ítem 42 / EN 44.
const gen = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const real893 = 'Lo que nos dijo una clienta después de probar Aceite siciliano en La Vita é Bella\n\n¿Cuántas veces te pasó que tenías un plato espectacular y le faltaba ese toque especial?\n\nEl aceite siciliano de La Vita é Bella es la respuesta: extra virgen, prensado en frío y baja acidez.\n\nPedilo hoy en tiendalavitaebella.com.ar y llevá Sicilia a tu mesa, sin importar dónde estés en el país.';
const corto893 = 'Lo que nos dijo una clienta después de probar el aceite siciliano.\nExtra virgen, prensado en frío y baja acidez.\nPedilo hoy en tiendalavitaebella.com.ar y recibilo en tu casa.';
check('893 real rechazado por TESTIMONIO-SIN-CITA (motivo propio, no largo)', gen.captionPasses(real893).ok === false && gen.captionPasses(real893).reason.includes('TESTIMONIO-SIN-CITA'));
check('893 acortado rechazado (pre-fix ok=true)', gen.captionPasses(corto893).ok === false);
check('variante: una clienta nos contó, sin cita', gen.captionPasses('Una clienta nos contó que cambió su cocina.\nExtra virgen de Sicilia, prensado en frío.\nPedilo hoy en tiendalavitaebella.com.ar.').ok === false);
check('control: cita real entre comillas pasa', gen.captionPasses('«No vuelvo al aceite común», nos dijo Marta, clienta de Núñez.\nExtra virgen de Sicilia, prensado en frío.\nPedilo hoy en tiendalavitaebella.com.ar.').ok === true);
check('control: anuncio + cita en el cuerpo pasa', gen.captionPasses('Lo que nos dijo una clienta: «desde que lo probé, no compro otro».\nExtra virgen, prensado en frío.\nPedilo hoy en tiendalavitaebella.com.ar.').ok === true);
check('control: reescritura de 893 sin testimonio pasa', gen.captionPasses('Extra virgen de Sicilia, prensado en frío y baja acidez. 🇮🇹\nPedilo hoy en tiendalavitaebella.com.ar y recibilo en tu casa.').ok === true);
check('EN mirror sin cita rechazado', gen.captionPassesEn('What a customer told us after trying our Sicilian oil.\nExtra virgin, cold pressed, low acidity.\nOrder today and get it at home.').ok === false);
check('EN control: cita real pasa', gen.captionPassesEn('"I will never go back to regular oil," Marta told us.\nExtra virgin from Sicily, cold pressed.\nOrder today and get it at home.').ok === true);
check('889 casa ES sigue pasando', gen.captionPasses('El de al lado postea todos los días. Mañana posteás vos: Posty deja tu Instagram listo todos los días, con tu producto real, sin que muevas un dedo.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.').ok === true);
check('890 casa EN sigue pasando', gen.captionPassesEn('The shop next door posts every day. Tomorrow, you post: Posty keeps your Instagram ready every day, with your real product, without you lifting a finger.\n🚀 We launch on February 1. Join the waitlist from the link.').ok === true);
check('checklist ES ítem 42 presente', String(style.CAPTION_CHECKLIST || JSON.stringify(style)).includes('TESTIMONIO-SIN-CITA'));
check('checklist EN ítem 44 presente', JSON.stringify(style).includes('TESTIMONIAL-WITHOUT-QUOTE'));
console.log(`\n${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
