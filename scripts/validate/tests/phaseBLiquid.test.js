/**
 * Unit tests for T45, T46, T47 (`phaseB.js`), T67 (`phaseB2.js`), and
 * `metricsIonPairs.js`.
 * **Validates: Requirements 24.4, 24.5, 24.6, 24.7, 25.2, 25.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TESTS as B } from './phaseB.js';
import {
  TESTS as B2,
  T67,
  T67_FRAMES,
  T67_STRIDE,
  checkT67,
  peakBelow,
  t67Metrics,
} from './phaseB2.js';
import { T45, T45_FRAMES, T45_STRIDE, checkT45, t45Metrics } from './phaseBT45.js';
import { T46, T46_FRAMES, T46_STRIDE, checkT46, t46Metrics } from './phaseBT46.js';
import { T47, T47_FRAMES, T47_STRIDE, checkT47, clusterText } from './phaseBT47.js';
import { ionPairs } from '../metricsIonPairs.js';
import { refEntry } from './baselineT3.js';
const wrap = (/** @type {number} */ v, /** @type {number} */ L) => ((v % L) + L) % L;
/** H₂O per O: H1 96 pm along +x (linear H-bond donor to an O 280 pm along x), H2 at 104.5°. */
const waters = (/** @type {number[][]} */ os, /** @type {number} */ L) =>
  os
    .flatMap(([x, y, z]) => [
      ['O', x, y, z],
      ['H', x + 96, y, z],
      ['H', x - 24.0, y + 92.9, z],
    ])
    .map(([el, x, y, z]) => ({ el: String(el), p: [x, y, z].map((v) => wrap(Number(v), L)) }));
const trajFrame = (
  /** @type {number} */ frame,
  /** @type {{ el: string, p: number[] }[]} */ atoms,
) => ({
  frame,
  i: atoms.map((_, k) => k),
  el: atoms.map((a) => a.el),
  pos: atoms.flatMap((a) => a.p),
  vel: Array(3 * atoms.length).fill(0),
  q: Array(atoms.length).fill(0),
});
/** Traj of `frames / stride + 1` snapshots; `at(t)` gives the atoms of snapshot t. */
const traj = (
  /** @type {number} */ stride,
  /** @type {number} */ frames,
  /** @type {(t: number) => any[]} */ at,
) => ({
  stride,
  frames: Array.from({ length: frames / stride + 1 }, (_, t) => trajFrame(t * stride, at(t))),
});
const row = (/** @type {any} */ t, extra = {}) => ({
  block: 'run',
  seed: '8',
  status: 'ok',
  overflow: 0,
  traj: t,
  ...extra,
});
test('T45–T47 are in phaseB TESTS and T67 in phaseB2 TESTS with the stated blocks', () => {
  assert.deepEqual(B.slice(3, 6), [T45, T46, T47]);
  assert.deepEqual(B2, [T67]);
  for (const [t, scene, frames, stride] of [
    [T45, 'water_liquid', T45_FRAMES, T45_STRIDE],
    [T46, 'oil_water', T46_FRAMES, T46_STRIDE],
    [T47, 'nh3_hcl', T47_FRAMES, T47_STRIDE],
    [T67, 'water_liquid', T67_FRAMES, T67_STRIDE],
  ]) {
    const [b] = /** @type {any} */ (t).matrix;
    assert.deepEqual(b.axes.scene, [scene]);
    assert.deepEqual(b.axes.frames, [frames]);
    assert.equal(b.axes.seed.length, 6);
    assert.ok(b.detail.includes(`traj:${stride}`));
  }
});
test('T45 entry records the criterion, convention, and band derivation (Req 24.7)', () => {
  const e = refEntry('water.hbond_count');
  assert.equal(e.value, 3.61);
  assert.equal(e.uncertainty, 0.1);
  assert.match(e.conditions.hbond_criterion, /3\.5 A.*30 deg/);
  assert.match(e.conditions.hbond_counting, /donor.*acceptor/);
  for (const v of ['3.60', '3.62', '3.67', '3.71']) assert.ok(e.derivation.includes(v), v);
});
test('t45Metrics and checkT45: a linear H-bonded chain of 5 gives 2·4/5 = 1.6 per molecule', () => {
  const L = 1564;
  const chain = waters(
    [0, 1, 2, 3, 4].map((k) => [100 + 280 * k, 700, 700]),
    L,
  );
  const m = t45Metrics(row(traj(T45_STRIDE, T45_FRAMES, () => chain)));
  assert.ok(Math.abs(/** @type {number} */ (m.hb) - 1.6) < 1e-12, `${m.hb}`);
  assert.equal(m.snaps, 51);
  const r = checkT45([row(traj(T45_STRIDE, T45_FRAMES, () => chain))]);
  assert.equal(r.pass, false);
  assert.match(r.detail, /FAIL HB\/mol 1\.600 outside 3\.61 ± 0\.2805/);
  assert.equal(checkT45([]).pass, false);
  assert.match(
    checkT45([{ block: 'run', seed: '8', status: 'ok', overflow: 0 }]).detail,
    /no traj detail/,
  );
});
test('T46: a mixed lattice that separates into two slabs gains like neighbours', () => {
  const L = 1750,
    a = L / 6;
  const sites = [];
  for (let x = 0; x < 6; x++)
    for (let y = 0; y < 6; y++) for (let z = 0; z < 6; z++) sites.push([x * a, y * a, z * a]);
  const atoms = (/** @type {(s: number[], k: number) => boolean} */ isC) =>
    sites.map((s, k) => ({ el: isC(s, k) ? 'C' : 'O', p: s }));
  const mixed = atoms((_, k) => k % 2 === 0),
    split = atoms((s) => s[0] < 3 * a);
  const t = traj(T46_STRIDE, T46_FRAMES, (k) => (k === 0 ? mixed : split));
  const m = t46Metrics(row(t));
  assert.ok(/** @type {number} */ (m.delta) >= 0.1, `${m.first} → ${m.last}`);
  assert.equal(checkT46([row(t)]).pass, true);
  const flat = traj(T46_STRIDE, T46_FRAMES, () => mixed);
  assert.match(checkT46([row(flat)]).detail, /FAIL gain 0\.000 < 0\.1/);
});
test('ionPairs: NH₄⁺ next to a bare Cl is a pair; an H-bonded NH₃···HCl complex is not', () => {
  const L = 2400,
    box = /** @type {[number, number, number]} */ ([L, L, L]);
  let i = 0;
  const at = (/** @type {string} */ el, /** @type {number} */ x, y = 1000, z = 1000) => ({
    i: i++,
    el,
    x,
    y,
    z,
  });
  // Ion pair: N at 500 with four H at 101 pm; Cl 330 pm away, no H.
  const pair = [
    at('N', 500),
    at('H', 601),
    at('H', 399),
    at('H', 500, 1101),
    at('H', 500, 899),
    at('Cl', 830),
  ];
  // Complex: N at 1500 with three H; HCl with H 190 pm from N and 127 pm from Cl.
  const cplx = [
    at('N', 1500),
    at('H', 1500, 1101),
    at('H', 1500, 899),
    at('H', 1500, 1000, 1101),
    at('H', 1690),
    at('Cl', 1817),
  ];
  const m = ionPairs([...pair, ...cplx], box);
  assert.deepEqual([m.pairs, m.nh4, m.clFree, m.limiting, m.fraction], [1, 1, 1, 2, 0.5]);
  assert.deepEqual(m.clusters, [2, 2]);
  assert.equal(clusterText([2, 2, 1]), '2×2,1×1');
});
test('checkT47 fails below 50 % and reports pairs and clusters', () => {
  const L = 2400;
  const atoms = [
    ['N', 500, 1000, 1000],
    ['H', 601, 1000, 1000],
    ['H', 399, 1000, 1000],
    ['H', 500, 1101, 1000],
    ['H', 500, 899, 1000],
    ['Cl', 830, 1000, 1000],
    ['N', 1500, 2000, 2000],
    ['H', 1601, 2000, 2000],
    ['Cl', 300, 300, 300],
    ['H', 427, 300, 300],
  ].map(([el, x, y, z]) => ({
    el: String(el),
    p: [Number(x), Number(y), Number(z)].map((v) => wrap(v, L)),
  }));
  const r = checkT47([
    row(
      traj(T47_STRIDE, T47_FRAMES, () => atoms),
      { charge_model_used: 'qeq' },
    ),
  ]);
  assert.equal(r.pass, true, r.detail);
  assert.match(r.detail, /pairs:1\/2 fraction:0\.500 NH4\+:1 Cl-:1 .*model:qeq/);
  const half = atoms.slice(0, 5).concat(atoms.slice(6));
  assert.match(
    checkT47([row(traj(T47_STRIDE, T47_FRAMES, () => half))]).detail,
    /FAIL fraction 0\.000 < 0\.5/,
  );
});
test('peakBelow finds the highest bin in the window and refines it', () => {
  const r = Array.from({ length: 200 }, (_, k) => k * 2 + 1);
  const g = r.map((x) => Math.exp(-(((x - 185) / 20) ** 2)) + (x > 260 ? 2 : 0));
  const p = peakBelow({ r, g }, 120, 240);
  assert.ok(p && Math.abs(p.r - 185) < 0.5, `${p?.r}`);
  assert.equal(peakBelow({ r, g: g.map(() => 0) }, 120, 240), null);
  // Rising through the window (no first-shell maximum): no peak.
  assert.equal(peakBelow({ r, g: r.map((x) => x / 100) }, 120, 240), null);
});
test('t67Metrics and checkT67: a static simple-cubic lattice puts the g_OO peak at the spacing and fails', () => {
  const L = 1564,
    a = L / 4;
  const os = [];
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) os.push([x * a, y * a, z * a]);
  const w = waters(os, L);
  const t = traj(T67_STRIDE, T67_FRAMES, () => w);
  const m = t67Metrics(row(t));
  assert.ok(!('error' in m));
  assert.ok(Math.abs(/** @type {number} */ (m.pos) - a) < 3, `${m.pos}`);
  assert.equal(m.snaps, 51);
  const r = checkT67([row(t)]);
  assert.equal(r.pass, false);
  assert.match(r.detail, /r_OO 39\d\.\d outside 280 ± 15 pm/);
  assert.match(r.detail, /pending/);
  assert.equal(r.expected.g_OH_g_HH, 'pending');
  assert.equal(checkT67([]).pass, false);
});
