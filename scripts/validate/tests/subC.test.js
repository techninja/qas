/** Unit coverage for the Phase C target metrics and registration. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../registry.js';
import { register, TESTS } from './subC.js';
import {
  ANNIHILATION_KEV,
  COMPTON_PM,
  HC_EV_NM,
  annihilationMetric,
  balmerMetric,
  comptonMetric,
  photoelectricMetric,
  rydbergNm,
} from './subCMetrics.js';

const ray = (from, to, energyEv, flags) => [1, ...from, ...to, energyEv, flags];
const ix = (type, deposit = 0, bind = 0, secondary = 0) => [
  0,
  type,
  0,
  0,
  0,
  1,
  0,
  0,
  deposit,
  bind,
  1,
  secondary,
  0,
  0,
  0,
];

test('subC registers four non-phase Target_Tests', () => {
  const reg = createRegistry();
  register(reg);
  assert.deepEqual(reg.ids(), [
    'sub.balmer',
    'sub.photoelectric',
    'sub.compton',
    'sub.annihilation',
  ]);
  assert.ok(TESTS.every((x) => x.kind === 'target' && x.phase === undefined));
});

test('Balmer metrics compare emitted wavelengths with Rydberg', () => {
  const expected = rydbergNm(2, 3);
  assert.ok(Math.abs(expected - 656.4696) < 0.001, expected);
  const pass = balmerMetric(3, [ray([0, 0, 0], [1, 0, 0], HC_EV_NM / expected, 1)]);
  assert.equal(pass.pass, true);
  const fail = balmerMetric(3, [ray([0, 0, 0], [1, 0, 0], HC_EV_NM / (expected + 0.01), 1)]);
  assert.equal(fail.pass, false);
});

test('photoelectric metric requires no below event and K = E minus B above', () => {
  const good = photoelectricMetric([ix(6)], [ix(5, 0.015, 0.0136, 0.0014)]);
  assert.equal(good.pass, true);
  assert.equal(good.metrics.below_photoelectrons, 0);
  assert.equal(photoelectricMetric([ix(5)], [ix(5, 0.015, 0.0136, 0.0013)]).pass, false);
});

test('Compton metric uses the angle and both kernel Photon_Rays', () => {
  const e0 = 100000;
  const lambda0Pm = (HC_EV_NM * 1000) / e0;
  const e1 = (HC_EV_NM * 1000) / (lambda0Pm + COMPTON_PM);
  const rays = [
    // A scattered PR row carries the post-scatter energy, as the kernel does.
    ray([0, 0, 0], [1, 0, 0], e1, 4),
    ray([1, 0, 0], [1, 1, 0], e1, 1),
  ];
  const metric = comptonMetric([ix(6, (e0 - e1) * 1e-3)], rays);
  assert.equal(metric.pass, true, metric.detail);
  assert.ok(Math.abs(metric.metrics.shift_pm - COMPTON_PM) < 1e-7);
  rays[1][7] *= 0.99;
  assert.equal(comptonMetric([ix(6, (e0 - e1) * 1e-3)], rays).pass, false);
});

test('annihilation metric requires two equal back-to-back tagged rays', () => {
  const e = ANNIHILATION_KEV * 1000;
  const pair = [ray([0, 0, 0], [1, 2, 0], e, 9), ray([0, 0, 0], [-1, -2, 0], e, 9)];
  const good = annihilationMetric([ix(7)], pair);
  assert.equal(good.pass, true, good.detail);
  assert.equal(good.metrics.photons, 2);
  pair[1][6] = 0.1;
  assert.equal(annihilationMetric([ix(7)], pair).pass, false);
});
