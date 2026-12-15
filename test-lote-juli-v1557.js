'use strict';
/* test-lote-juli-v1557.js — Juli 2026-12-15.
 * PUERTA M367: GATE-SIN-FALSE (fixture 641: entregada con sub-checks en
 * false y qa_gate_failed_checks vacío) + anti-degradación de marca de
 * Mora (645/646: la regeneración borró la etiqueta legible y entregó
 * sin marca) + PRIMEROS-EN-PROBARLO (id real 905, cuenta 161). */
const assert = require('assert');
const qaGate = require('./qa-gate');
const gen = require('./generator');
const hooks = require('./hooks');
const cs = require('./caption-style');

let passed = 0, failed = 0;
const ok = (name, fn) => { try { const r = fn(); if (r && r.then) return r.then(() => { passed++; console.log('  ✓', name); }).catch((e) => { failed++; console.log('  ×', name, '—', e.message); }); passed++; console.log('  ✓', name); } catch (e) { failed++; console.log('  ×', name, '—', e.message); } };

const ALL_TRUE = { texto_ok: true, headline_complete: true, headline_clear: true, client_logo_ok: true, no_posty_face: true, brand_ok: true, colores_ok: true, claims_ok: true, mobile_ok: true, anatomia_ok: true, contraste_ok: true, elementos_ok: true, headline_empty_space_ok: true };

(async () => {
  console.log('== GATE-SIN-FALSE ==');
  await ok('641: sub-check conocido en false bloquea y se nombra', () => {
    const qa = { ...ALL_TRUE, colores_ok: false };
    assert.strictEqual(qaGate.qaGatePassed(qa), false);
    assert.deepStrictEqual(qaGate.qaGateFailedChecks(qa), ['colores']);
  });
  await ok('check nuevo *_ok fuera de GATE_CHECKS también bloquea y se nombra', () => {
    const qa = { ...ALL_TRUE, fidelidad_ok: false };
    assert.strictEqual(qaGate.qaGatePassed(qa), false);
    assert.ok(qaGate.qaGateFailedChecks(qa).includes('fidelidad_ok'));
  });
  await ok('todo true pasa y failedChecks vacío', () => {
    assert.strictEqual(qaGate.qaGatePassed(ALL_TRUE), true);
    assert.deepStrictEqual(qaGate.qaGateFailedChecks(ALL_TRUE), []);
  });
  await ok('detalle/false no-check no bloquea', () => {
    assert.strictEqual(qaGate.qaGatePassed({ ...ALL_TRUE, detalle: 'ok', es_demo: false }), true);
  });
  await ok('loop: candidata con false nunca delivered, va a bandeja nombrada', async () => {
    const r = await qaGate.runQaGate({
      basePrompt: 'p', initialAbs: '/a.png', initialPub: '/media/a.png', maxAttempts: 2,
      evaluate: async () => ({ ...ALL_TRUE, fidelidad_ok: false }),
      generate: async () => 'b64', save: async () => ({ abs: '/b.png', pub: '/media/b.png' }),
      composite: async () => {}, retain: async () => {},
    });
    assert.strictEqual(r.outcome, 'bandeja');
    assert.ok(r.failedChecks.includes('fidelidad_ok'));
  });

  console.log('== ANTI-DEGRADACIÓN DE MARCA (645/646) ==');
  await ok('regenerada sin marca: se conserva la auditada con marca, nunca la sin-marca', async () => {
    const evals = [
      { ...ALL_TRUE, colores_ok: false }, // marca legible, falla colores
      { ...ALL_TRUE, client_logo_ok: false }, // regenerada: perdió la marca
    ];
    let i = 0;
    const r = await qaGate.runQaGate({
      basePrompt: 'p', initialAbs: '/a.png', initialPub: '/media/a.png', maxAttempts: 2,
      evaluate: async () => evals[i++],
      generate: async () => 'b64', save: async () => ({ abs: '/b.png', pub: '/media/b.png' }),
      composite: async () => {}, retain: async () => {},
    });
    assert.strictEqual(r.outcome, 'bandeja');
    assert.strictEqual(r.path, '/media/a.png', 'path final = auditada con marca');
    assert.ok(r.failedChecks.includes('client_logo_ok'));
    assert.ok(/degradó la marca/.test(r.reason), r.reason);
  });
  await ok('regenerada que conserva marca y pasa: delivered normal', async () => {
    const evals = [{ ...ALL_TRUE, colores_ok: false }, { ...ALL_TRUE }];
    let i = 0;
    const r = await qaGate.runQaGate({
      basePrompt: 'p', initialAbs: '/a.png', initialPub: '/media/a.png', maxAttempts: 3,
      evaluate: async () => evals[i++],
      generate: async () => 'b64', save: async () => ({ abs: '/b.png', pub: '/media/b.png' }),
      composite: async () => {}, retain: async () => {},
    });
    assert.strictEqual(r.outcome, 'delivered');
    assert.strictEqual(r.path, '/media/b.png');
  });
  await ok('sin candidata con marca previa: bandeja con el último path (sin inventar)', async () => {
    const r = await qaGate.runQaGate({
      basePrompt: 'p', initialAbs: '/a.png', initialPub: '/media/a.png', maxAttempts: 1,
      evaluate: async () => ({ ...ALL_TRUE, client_logo_ok: false }),
      generate: async () => 'b64', save: async () => ({ abs: '/b.png', pub: '/media/b.png' }),
      composite: async () => {}, retain: async () => {},
    });
    assert.strictEqual(r.outcome, 'bandeja');
    assert.strictEqual(r.path, '/media/a.png');
    assert.ok(r.failedChecks.includes('client_logo_ok'));
  });

  console.log('== PRIMEROS-EN-PROBARLO (905 real) ==');
  const cap905 = 'Nuevo en La Vita é Bella: Aceites de oliva Extra Virgen, y fuimos los primeros en probarlo\n\n¿Cuántas veces te pasó que compraste aceite y no sabés qué tipo es? Pedilo hoy y recibilo en todo el país en tiendalavitaebella.com.ar.';
  await ok('905 real rechazado con motivo propio', () => {
    const chk = gen.captionPasses(cap905, { business: 'La Vita é Bella', dna: null });
    assert.strictEqual(chk.ok, false);
    assert.ok(/PRIMEROS-EN-PROBARLO/.test(chk.reason), chk.reason);
  });
  await ok('hookFits: h17 con rótulo plural no encaja', () => {
    const h17 = hooks.HOOKS.find((h) => h.id === 'h17');
    assert.strictEqual(hooks.hookFits(h17, { tema: 'Aceites de oliva Extra Virgen', negocio: 'La Vita é Bella' }), false);
  });
  await ok('control singular concreto sigue pasando (caption y hook)', () => {
    const cap = 'Nuevo en Librería Central: la edición ilustrada de Rayuela, y fuimos los primeros en probarla.\n\nPasá por el local y llevate la tuya hoy.';
    const chk = gen.captionPasses(cap, { business: 'Librería Central', dna: null });
    assert.strictEqual(chk.ok, true, chk.reason);
    const h17 = hooks.HOOKS.find((h) => h.id === 'h17');
    assert.strictEqual(hooks.hookFits(h17, { tema: 'la edición ilustrada de Rayuela', negocio: 'Librería Central' }), true);
  });
  await ok('reescritura del 905 pasa la puerta', () => {
    const cap = 'Extra virgen de Sicilia, prensado en frío y de baja acidez. 🇮🇹\nPedilo en tiendalavitaebella.com.ar y recibilo en tu casa.';
    const chk = gen.captionPasses(cap, { business: 'La Vita é Bella', dna: null });
    assert.strictEqual(chk.ok, true, chk.reason);
  });
  await ok('checklist ítem 43 presente', () => {
    const all = JSON.stringify(cs);
    assert.ok(/PRIMEROS-EN-PROBARLO/.test(all));
  });
  await ok('901/902 de la casa siguen pasando', () => {
    assert.strictEqual(gen.captionPasses('Día 1. Tu semana lista. Arrancás con Posty y tu Instagram queda posteando todos los días, con tu producto real, sin que tengas que pensar qué subir.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.', { business: 'Posty', dna: null }).ok, true);
    assert.strictEqual(gen.captionPassesEn('Day 1. Your week, ready. You start with Posty and your Instagram posts every day, with your real product, without you having to think about what to post.\n🚀 We launch on February 1. Join the waitlist from the link.', { business: 'Posty' }).ok, true);
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
