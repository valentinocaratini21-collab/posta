// Suite JULI v1572 — CALQUE-VACIO (fixture real 984, cuenta 138 EN)
// «Don't let the empty take over your account» pasaba captionPassesEn
// entero (ok=true contra HEAD v1571, corrida 2026-12-26): «the empty»
// como sustantivo es el calco palabra por palabra de «el vacío».
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }
const CAP984 = "That feeling of looking at your Instagram and finding nothing... 😅 Don't let the empty take over your account. Posty takes care of posting for you, every day.\n🚀 We launch on February 1. Join the waitlist from the link.";
const CAP976 = "That empty spot on your Instagram doesn't have to be there. 😅\nI take care of your account: we build your week of posts, designs and copy that speak about your business. You just approve, and that's it.\n🚀 We launch on February 1. Join the waitlist from the link.";
const EMPTY_SPACE = "The empty space on your shelf is where the new line goes. Real product, real photo, posted for you every day.\n🚀 We launch on February 1. Join the waitlist from the link.";
const EMPTY_FEED = "Nobody buys from the empty feed. Posty fills yours with your real product, one post a day, without you lifting a finger.\n🚀 We launch on February 1. Join the waitlist from the link.";
const EMPTINESS_OK = "Don't let the emptiness take over your account. Posty takes care of posting for you, every day.\n🚀 We launch on February 1. Join the waitlist from the link.";
{ const r = gen.captionPassesEn(CAP984, { business: 'Posty' }); ok('984 cae por CALQUE-VACIO', r.ok === false && /CALQUE-VACIO/.test(r.reason)); }
{ const r = gen.captionPassesEn(CAP976, { business: 'Posty' }); ok('976 («that empty spot», adjetivo) pasa', r.ok === true); }
{ const r = gen.captionPassesEn(EMPTY_SPACE, { business: 'Posty' }); ok('«the empty space» (sustantivo real después) pasa', r.ok === true); }
{ const r = gen.captionPassesEn(EMPTY_FEED, { business: 'Posty' }); ok('«the empty feed» pasa', r.ok === true); }
{ const r = gen.captionPassesEn(EMPTINESS_OK, { business: 'Posty' }); ok('«the emptiness» (forma nativa) pasa', r.ok === true); }
{ const items = JSON.stringify(cs); ok('caption-style ítem EN 49 CALQUE-VACIO presente', /CALQUE-VACIO/.test(items) && /984/.test(items)); }
console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
