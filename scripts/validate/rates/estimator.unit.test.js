import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bimolecular, firstOrderFromSurvival, unimolecular } from './estimator.js';
import { chi2Quantile, garwood, regGammaP } from './gamma.js';

const close = (a, b, rel = 1e-3, msg = '') =>
  assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-300), `${msg} ${a} vs ${b}`);

test('regGammaP matches closed forms', () => {
  // P(1, x) = 1 − e^{−x}; P(0.5, x) = erf(√x) → P(0.5, 1) = erf(1)
  for (const x of [0.1, 1, 5, 30]) close(regGammaP(1, x), 1 - Math.exp(-x), 1e-12, `x=${x}`);
  close(regGammaP(0.5, 1), 0.8427007929497149, 1e-12);
  assert.equal(regGammaP(3, 0), 0);
});

test('chi2Quantile matches standard table values', () => {
  close(chi2Quantile(0.95, 1), 3.841459, 1e-6);
  close(chi2Quantile(0.975, 2), 7.377759, 1e-6);
  close(chi2Quantile(0.025, 20), 9.590777, 1e-6);
  close(chi2Quantile(0.975, 22), 36.78071, 1e-6);
});

test('garwood 95 % interval matches the exact Poisson table', () => {
  const table = {
    0: [0, 3.689],
    1: [0.0253, 5.572],
    2: [0.2422, 7.225],
    5: [1.623, 11.668],
    10: [4.795, 18.39],
    20: [12.217, 30.889],
  };
  for (const [k, [lo, hi]] of Object.entries(table)) {
    const [l, h] = garwood(Number(k));
    if (lo === 0) assert.equal(l, 0);
    else close(l, lo, 1e-3, `k=${k} lower`);
    close(h, hi, 1e-3, `k=${k} upper`);
  }
  assert.throws(() => garwood(-1), RangeError);
  assert.throws(() => garwood(1.5), RangeError);
});

test('bimolecular converts counts in nm³ / ps to cm³ molecule⁻¹ s⁻¹', () => {
  // 1 event, 1 A and 1 B in 1 nm³ over 1 ps: k = V/(t·nA·nB) = 1e-21 cm³ / 1e-12 s
  const r = bimolecular({ events: 1, nA: 1, nB: 1, volumeNm3: 1, timePs: 1 });
  close(r.k, 1e-9, 1e-12);
  assert.equal(r.events, 1);
  assert.equal(r.units, 'cm3 molecule-1 s-1');
  close(r.ci[0], 0.0253 * 1e-9, 1e-3);
  close(r.ci[1], 5.572 * 1e-9, 1e-3);
});

test('bimolecular gives the same k in the kernel pm³ box with fs time and from densities', () => {
  const ref = bimolecular({ events: 12, nA: 4, nB: 30, volumeNm3: 125, timePs: 50 });
  const pm = bimolecular({ events: 12, nA: 4, nB: 30, volumePm3: 125e9, timeFs: 50_000 });
  // densities in molecule cm⁻³: 4/125 nm⁻³ = 3.2e19 cm⁻³, 30/125 nm⁻³ = 2.4e20 cm⁻³
  const dens = bimolecular({
    events: 12,
    cA: 3.2e19,
    cB: 2.4e20,
    volumeCm3: 125e-21,
    timeS: 50e-12,
  });
  close(pm.k, ref.k, 1e-12);
  close(dens.k, ref.k, 1e-12);
  close(ref.k, (12 * 125e-21) / (50e-12 * 4 * 30), 1e-12);
  assert.ok(ref.ci[0] < ref.k && ref.k < ref.ci[1]);
});

test('bimolecular with zero events reports k = 0 and a finite upper bound', () => {
  const r = bimolecular({ events: 0, nA: 2, nB: 2, volumeNm3: 8, timePs: 10 });
  assert.equal(r.k, 0);
  assert.equal(r.events, 0);
  assert.equal(r.ci[0], 0);
  close(r.ci[1], (3.689 * 8e-21) / (10e-12 * 4), 1e-3);
});

test('bimolecular rejects ambiguous or missing units', () => {
  assert.throws(
    () => bimolecular({ events: 1, nA: 1, nB: 1, volumeNm3: 1, volumePm3: 1e9, timePs: 1 }),
    TypeError,
  );
  assert.throws(() => bimolecular({ events: 1, nA: 1, nB: 1, volumeNm3: 1 }), TypeError);
  assert.throws(
    () => bimolecular({ events: 1, nA: 0, nB: 1, volumeNm3: 1, timePs: 1 }),
    RangeError,
  );
});

test('unimolecular k = events / (n·t) in s⁻¹', () => {
  const r = unimolecular({ events: 10, n: 100, timePs: 20 });
  close(r.k, 10 / (100 * 20e-12), 1e-12);
  assert.equal(r.events, 10);
  close(r.ci[0], 4.795 / (100 * 20e-12), 1e-3);
  close(r.ci[1], 18.39 / (100 * 20e-12), 1e-3);
  close(unimolecular({ events: 10, n: 100, timeFs: 20_000 }).k, r.k, 1e-12);
});

test('firstOrderFromSurvival k = ln(n0/nT)/t with mapped interval', () => {
  const r = firstOrderFromSurvival({ n0: 100, nT: 90, timePs: 10 });
  close(r.k, Math.log(100 / 90) / 10e-12, 1e-12);
  assert.equal(r.events, 10);
  close(r.ci[0], -Math.log(1 - 4.795 / 100) / 10e-12, 1e-3);
  close(r.ci[1], -Math.log(1 - 18.39 / 100) / 10e-12, 1e-3);
  // all survive → k = 0; all lost → k = ∞
  assert.equal(firstOrderFromSurvival({ n0: 5, nT: 5, timeFs: 1000 }).k, 0);
  const all = firstOrderFromSurvival({ n0: 3, nT: 0, timePs: 1 });
  assert.equal(all.k, Infinity);
  assert.equal(all.ci[1], Infinity);
  assert.throws(() => firstOrderFromSurvival({ n0: 3, nT: 4, timePs: 1 }), RangeError);
});
