/**
 * Unit tests for T33 (`peroxide_hot_3d`).
 * **Validates: Requirements 16.2, 16.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  T33,
  T33_BATH_K,
  T33_FRAMES,
  T33_N0,
  checkT33,
  t33Metrics,
  t33Reference,
} from './phaseA2T33.js';
import { TESTS } from './phaseA2.js';
import { refEntry } from './baselineT3.js';
import { referenceValue } from '../reference.js';
const ENTRY = refEntry('rxn.h2o2.k_inf');
const row = (seed, products, more = {}) => ({
  block: 'run',
  seed,
  status: 'ok',
  overflow: 0,
  products,
  ...more,
});
test('T33 is in phaseA2 TESTS with one run block over six seeds at 6000 frames', () => {
  assert.ok(TESTS.includes(T33));
  assert.equal(T33.kind, 'target');
  const [b] = T33.matrix;
  assert.equal(b.id, 'run');
  assert.deepEqual(b.axes.scene, ['peroxide_hot_3d']);
  assert.deepEqual(b.axes.frames, [T33_FRAMES]);
  assert.equal(b.axes.seed.length, 6);
});
test('t33Reference: Troe form at the bath, flagged as extrapolated above 1500 K', () => {
  const hot = t33Reference(ENTRY);
  assert.equal(hot.T, T33_BATH_K);
  assert.ok(hot.extrapolated);
  assert.ok(Math.abs(hot.k / 4.926e10 - 1) < 1e-3, `${hot.k}`);
  // D5: 32 · k · 9 ps ≥ 10 expected events at the bath.
  assert.ok(T33_N0 * hot.k * T33_FRAMES * 1.5e-15 >= 10);
  const inRange = t33Reference(ENTRY, 1000);
  assert.equal(inRange.extrapolated, false);
  assert.ok(
    Math.abs(inRange.k / /** @type {number} */ (referenceValue(ENTRY, { T_K: 1000 })) - 1) < 1e-12,
  );
});
test('t33Metrics: first-order k from H₂O₂ survival over 9 ps', () => {
  const m = t33Metrics(row('34', { H2O2: 16, H2O: 10, O2: 2 }));
  assert.equal(m.nT, 16);
  assert.ok(Math.abs(m.rate.k - Math.log(2) / 9e-12) / m.rate.k < 1e-9);
  assert.equal(m.rate.events, 16);
  assert.ok(m.rate.ci[0] < m.rate.k && m.rate.k < m.rate.ci[1]);
  assert.equal(m.H2O, 10);
  assert.equal(m.O2, 2);
});
test('checkT33 passes on k within ×/÷3 and O₂ ≥ 1 on every seed', () => {
  // k_ref·t = 0.443, so 32·e^−0.443 ≈ 20.5 survivors.
  const ok = checkT33(
    [row('34', { H2O2: 20, H2O: 8, O2: 1 }), row('35', { H2O2: 22, H2O: 6, O2: 2 })],
    ENTRY,
  );
  assert.equal(ok.pass, true, ok.detail);
  assert.equal(ok.metrics.seeds, '2/2');
  assert.match(ok.expected['rxn.h2o2.k_inf'], /extrapolated/);
});
test('checkT33 fails on no O₂, a rate outside the band, and a bad row', () => {
  const noO2 = checkT33([row('34', { H2O2: 20, H2O: 8 })], ENTRY);
  assert.equal(noO2.pass, false);
  assert.match(noO2.detail, /O2 0 < 1/);
  const none = checkT33([row('34', { H2O2: 32, O2: 1 })], ENTRY);
  assert.equal(none.pass, false);
  assert.match(none.detail, /outside/);
  const all = checkT33([row('34', { O2: 5 })], ENTRY);
  assert.equal(all.pass, false);
  const err = checkT33([row('34', {}, { status: 'error', error: 'boom' })], ENTRY);
  assert.equal(err.pass, false);
  assert.match(err.detail, /boom/);
  assert.equal(checkT33([], ENTRY).pass, false);
});
