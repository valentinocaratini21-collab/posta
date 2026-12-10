// test-lote-juli-v1546.js — EN-FLUFF (Juli, 2026-12-10)
// La puerta ES rechaza desde 2026-10-30 la promesa vacía («hacerte la
// vida más fácil» id 516, «sin complicaciones» ids 408/450), el CTA vacío
// «no te lo pierdas» y «garantizado» sin plazo, pero captionPassesEn
// dejaba pasar la traducción literal entera (verificado contra HEAD
// v1545: los tres casos daban ok=true). Fix: firmas espejo en
// BANNED_PHRASES_EN + guarda guaranteed-sin-plazo + apóstrofo curvo
// normalizado + caption-style EN ítem 42.
const gen = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const CTA = ' Message us on WhatsApp and book your appointment right now today.';
check('EN dont miss out rechazado', !gen.captionPassesEn("Don't miss out on this weekend's drop at the shop." + CTA, { business: 'X' }).ok);
check('EN don’t (curvo) rechazado', !gen.captionPassesEn('Don’t miss out on this weekend’s drop at the shop.' + CTA, { business: 'X' }).ok);
check('EN make your life easier rechazado', !gen.captionPassesEn('Make your life easier with our service today.' + CTA, { business: 'X' }).ok);
check('EN hassle-free rechazado', !gen.captionPassesEn('A hassle-free service from start to finish today.' + CTA, { business: 'X' }).ok);
check('EN guaranteed sin plazo rechazado', !gen.captionPassesEn('Guaranteed quality in every job we do here.' + CTA, { business: 'X' }).ok);
check('EN guarantee con plazo pasa', gen.captionPassesEn('Every repair carries a 30-day guarantee on parts and labor.' + CTA, { business: 'X' }).ok);
check('EN guaranteed for 2 years pasa', gen.captionPassesEn('The frame is guaranteed for 2 years, in writing, from day one.' + CTA, { business: 'X' }).ok);
check('EN hecho concreto pasa (make it easier to book)', gen.captionPassesEn('We make it easier to book: pick a time, we confirm in minutes.' + CTA, { business: 'X' }).ok);
check('EN casa 864 sigue pasando', gen.captionPassesEn('Your week, already posted. Monday to Sunday, your Instagram goes out on its own — with your real product, at the same time. You run your business; Posty takes care of posting.\n🚀 We launch on February 1. Join the waitlist from the link.', { business: 'Posty' }).ok);
check('ES espejo intacto (sin complicaciones)', !gen.captionPasses('Un servicio sin complicaciones para tu negocio. Escribinos por WhatsApp y pedí tu turno hoy mismo.', { business: 'X' }).ok);
check('caption-style EN ítem 42 presente', style.CAPTION_CHECKLIST_EN.includes('42. NO EMPTY PROMISES (EN-FLUFF)'));
console.log(`\n${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
