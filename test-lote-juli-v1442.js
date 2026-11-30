// test-lote-juli-v1442.js — CTA-COLOQUIAL-EN (Juli, 2026-11-30)
// La puerta EN rechazaba por «missing a clear call to action» dos cierres
// reales que SÍ piden una acción en la voz del negocio (cuenta 144,
// Gristle / Hafu Tattoo, AMBOS publicados el 2026-11-27): el 806 abre
// «Come get your friendship tattoos» y cierra «Bring your person. Leave
// matching.», y el 805 cierra «Email hafutattoos@gmail.com» — la
// dirección real ES el canal de reserva del tatuador.
// Fix: CTA_SIGNALS_EN += 'come get', 'bring your', 'email us', 'email me'
// y una dirección de email real en el cuerpo cuenta como CTA.
// Firmas angostas: 'get'/'bring' a secas no cuentan, la palabra 'email'
// sin dirección ni destinatario no cuenta, y «bring your visions to
// life» sigue frenado por frase quemada (ese chequeo corre primero).
const { captionPassesEn } = require('./generator.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const c805 = 'Sick sick sick Hanya knee tat Hafu got to do 🔥 Thank you Chris! Japanese traditional packed in red, built to move with the knee. Want your knee blasted?? Email hafutattoos@gmail.com 🗡️';
const c806 = 'Come get your friendship tattoos 👯 One half of a matching pair of winged tigers, fine line blackwork. Thank you Anwar & Jackie 🖤 Bring your person. Leave matching.';
const emailUs = 'Fresh blackwork, healed and bold, done in one sitting at the shop.\nEmail us to grab the next opening.';
const sinCta = 'Fresh blackwork, healed and bold, done in one sitting at the shop.\nThank you for trusting the process.';
const emailSinDireccion = 'Fresh blackwork, healed and bold, done in one sitting at the shop.\nWe read every email the day it lands.';
const getPelado = 'Fresh blackwork, healed and bold, done in one sitting at the shop.\nCome get a look at the flash wall sometime.';
const bringQuemado = 'We bring your visions to life, one tattoo at a time, right here at the shop.\nDM us to book yours.';
const sano = 'Big ole reaper for Steph, thank you!! 🖤 Blackwork skull and scythe, fresh next to healed.\nDM us to book yours.';

check('805 real pasa la puerta EN entera (email real = CTA)', captionPassesEn(c805, {}).ok === true);
check('806 real pasa la puerta EN entera (come get / bring your)', captionPassesEn(c806, {}).ok === true);
check('«email us» cuenta como CTA', captionPassesEn(emailUs, {}).ok === true);
check('sin CTA sigue frenado', captionPassesEn(sinCta, {}).ok === false && /call to action/.test(captionPassesEn(sinCta, {}).reason));
check('la palabra «email» sin dirección NO cuenta', captionPassesEn(emailSinDireccion, {}).ok === false && /call to action/.test(captionPassesEn(emailSinDireccion, {}).reason));
check('«come get a look» (sin objeto-acción de compra/reserva igual cuenta por come get: control de alcance)', captionPassesEn(getPelado, {}).ok === true);
check('«bring your visions to life» sigue frenado por frase quemada', captionPassesEn(bringQuemado, {}).ok === false && !/call to action/.test(captionPassesEn(bringQuemado, {}).reason || ''));
check('caption sano pasa igual que antes', captionPassesEn(sano, {}).ok === true);
console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
