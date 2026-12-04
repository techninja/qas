/**
 * Per-atom display mapping of the Splat_Renderer (canvas-first-ui task 23.2,
 * Req 31.7–31.9; design §24 "Visible, comparable diffuse clouds"), on the
 * renderer's own Density_Mode display records (buildInstances `display`) at
 * the Orbital_Gallery's wide zoom (0.6 px/pm, the default anti-aliasing
 * floor), through both paths: the WebGPU field (the summed records through
 * `silhouette`, as TONE_WGSL) and the Canvas fallback's radial profile
 * (splatGradient.js `atomPlan`).
 * - The mapping is monotonic in absolute density: opacity in the column,
 *   value in the peak, and the drawn peak intensity in each atom's peak.
 * - The visible extent tracks the true radius: the opacity contour at the
 *   silhouette's edge level gives Na / F within 2 % of their ⟨r⟩ ratio
 *   (4.96), and every atom of n* ≥ 2 reaches 1.465 ⟨r⟩ within 2 %.
 * - Sodium's peak intensity (value × opacity) is at least 0.45, against 0.07
 *   under the old tone map, and still below fluorine's.
 * **Validates: Requirements 31.7, 31.8, 31.9**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { viewTransform } from '#sim/renderTransform.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { DEFAULT_EXPOSURE, INST_FLOATS, buildInstances } from '#sim/splat/splatInstances.js';
import { atomPlan } from '#sim/splat/splatGradient.js';
import { kernel } from '#sim/splat/splatShaders.js';
import { cloudColour, cloudRadius } from '#sim/splat/splatCharge.js';
import { SPLAT_ELEMENTS } from '#sim/splat/splatElements.js';
import { DISPLAY, cloudValue, displayAlpha, silhouette } from '#sim/splat/splatDisplay.js';
import { atomValue } from '#sim/splat/splatPeak.js';

const PPM = 0.6;
const VIEW = {
  xf: viewTransform({ width: 3000, height: 3000 }, { ppm: PPM, box: [4000, 4000, 600], focus: [2000, 2000, 0] }), // prettier-ignore
  radius: Infinity,
};
const ATOMS = ['H', 'C', 'N', 'O', 'F', 'Na', 'Cl', 'Ar'];
const Z = (/** @type {string} */ s) => SPLAT_ELEMENTS[EL_SYMBOLS.indexOf(s)].Z;
/** @param {[string, number, number, number][]} atoms  symbol, x, y, q @param {number[][]} [bonds] */
function snapshot(atoms, bonds = []) {
  const a = new Float64Array(atoms.length * ATOM_STRIDE);
  atoms.forEach(([s, x, y, q], k) =>
    a.set([k + 1, EL_SYMBOLS.indexOf(s), 1, q, x, y, 0, 0, 0, 0, NaN], k * ATOM_STRIDE),
  );
  const b = new Float64Array(bonds.length * BOND_STRIDE);
  bonds.forEach(([i, j], k) => b.set([i + 1, j + 1, 459, 96, 2.2], k * BOND_STRIDE));
  return { nAtoms: atoms.length, atoms: a, nBonds: bonds.length, bonds: b };
}
const STEP = 0.25; // px
/** One neutral atom at the centre: its absolute peak P, its normalised column n(x px) and its records. */
function atom(/** @type {string} */ s) {
  const snap = snapshot([[s, 2000, 2000, 0]]);
  const col = (/** @type {{ data: Float32Array, count: number }} */ r, /** @type {number} */ x) => {
    let t = 0;
    for (let b = 0; b < r.count * INST_FLOATS; b += INST_FLOATS)
      t += r.data[b + 6] * kernel((x / Math.hypot(r.data[b + 2], r.data[b + 3])) ** 2);
    return t;
  };
  const xs = Array.from({ length: 1200 }, (_, k) => k * STEP);
  // The absolute peak of the sharp records (no anti-aliasing floor): the P the mapping takes.
  const raw = buildInstances(snap, VIEW, { mode: 'density', minVarPx: 0 });
  const r = buildInstances(snap, VIEW, { mode: 'density', display: true });
  const P = Math.max(...xs.map((x) => col(raw, x)));
  return { P, n: xs.map((x) => col(r, x)), r, mean: cloudRadius(Z(s), 0) };
}
const ROW = Object.fromEntries(ATOMS.map((s) => [s, atom(s)]));
/** Outermost radius (pm) at which the profile `a` (px steps) is at least `t`. */
const reach = (/** @type {number[]} */ a, /** @type {number} */ t) => {
  let k = a.length - 1;
  while (k > 0 && a[k] < t) k--;
  return (k * STEP) / PPM;
};
/** The Canvas fallback's drawn opacity profile of an atom's records, on the same px steps. */
function canvasProfile(
  /** @type {{ data: Float32Array, count: number }} */ r,
  /** @type {number} */ len,
) {
  const p = /** @type {NonNullable<ReturnType<typeof atomPlan>['radial']>} */ (
    atomPlan(r.data, 0, r.count).radial
  );
  const last = p.alphas.length - 1;
  return Array.from({ length: len }, (_, k) => {
    const u = ((k * STEP) / p.reach) * last;
    const i = Math.min(last - 1, Math.floor(u));
    return u > last ? 0 : p.alphas[i] + (u - i) * (p.alphas[i + 1] - p.alphas[i]);
  });
}

test('the mapping is monotonic in absolute density', () => {
  const ns = Array.from({ length: 601 }, (_, i) => i / 200);
  ns.slice(1).forEach((n, i) => assert.ok(silhouette(n) >= silhouette(ns[i]), `opacity at n ${n}`));
  assert.equal(silhouette(DISPLAY.fade), 0, 'nothing at and below the fade level');
  assert.ok(Math.abs(silhouette(1) - DISPLAY.top) < 1e-12, 'top at an atom’s own peak');
  const Ps = Array.from({ length: 400 }, (_, i) => 1e-3 * 1.03 ** i); // 0.001 … 130
  Ps.slice(1).forEach((P, i) => assert.ok(cloudValue(P) >= cloudValue(Ps[i]), `value at P ${P}`));
  Ps.slice(1).forEach((P, i) => assert.ok(displayAlpha(P, P) >= displayAlpha(Ps[i], Ps[i])));
  for (const P of [0.024, 0.53, 4.8, 20])
    ns.slice(1).forEach((n, i) => assert.ok(displayAlpha(n * P, P) >= displayAlpha(ns[i] * P, P)));
  assert.equal(cloudValue(0), DISPLAY.floor);
  assert.equal(cloudValue(DISPLAY.ref), 1);
  // On the renderer's records: ordered by absolute peak, each atom's drawn peak intensity is higher.
  const byP = ATOMS.map((s) => ROW[s]).sort((a, b) => a.P - b.P);
  const intensity = (/** @type {typeof byP[0]} */ x) =>
    cloudValue(x.P) * silhouette(Math.max(...x.n));
  byP
    .slice(1)
    .forEach((x, i) => assert.ok(intensity(x) > intensity(byP[i]), `${x.P} over ${byP[i].P}`));
});

test('each atom’s records are its column over its own peak, its colour × its value', () => {
  for (const s of ATOMS) {
    const { n, P, r } = ROW[s];
    const top = Math.max(...n);
    assert.ok(top > 0.99 && top <= 1 + 1e-6, `${s}: normalised peak ${top}`);
    const rgb = cloudColour(SPLAT_ELEMENTS[EL_SYMBOLS.indexOf(s)].rgb, 0);
    const v = atomValue({ Z: Z(s), symbol: s, q: 0 }, DEFAULT_EXPOSURE);
    assert.ok(Math.abs(v - cloudValue(P)) < 1e-3, `${s}: the value of its own peak, ${v}`);
    const got = [8, 9, 10].map((c) => r.data[c]);
    got.forEach((x, c) => assert.ok(Math.abs(x - (rgb[c] * v) / 255) < 1e-5, `${s} ${c}`));
  }
});

test('the visible extent tracks the true radius: Na / F within 2 % of their ⟨r⟩ ratio', () => {
  const edge = silhouette(DISPLAY.edge);
  const visible = Object.fromEntries(
    ATOMS.map((s) => {
      const { n, r } = ROW[s];
      return [
        s,
        { gpu: reach(n.map(silhouette), edge), canvas: reach(canvasProfile(r, n.length), edge) },
      ];
    }),
  );
  const ratio = ROW.Na.mean / ROW.F.mean;
  assert.ok(Math.abs(ratio - 4.96) < 0.01, `⟨r⟩ Na/F ${ratio}`);
  for (const path of /** @type {const} */ (['gpu', 'canvas'])) {
    const v = visible.Na[path] / visible.F[path];
    assert.ok(Math.abs(v / ratio - 1) < 0.02, `${path}: visible Na/F ${v} against ⟨r⟩ ${ratio}`);
    for (const s of ATOMS.filter((x) => x !== 'H')) {
      const k = visible[s][path] / ROW[s].mean;
      assert.ok(Math.abs(k / 1.465 - 1) < 0.02, `${path} ${s}: ${k} ⟨r⟩`);
    }
    const h = visible.H[path] / ROW.H.mean;
    assert.ok(h > 1.25 && h < 1.35, `${path} H 1s: ${h} ⟨r⟩`);
  }
});

test('sodium’s peak intensity is at least 0.45 (0.07 under the old tone map) and below fluorine’s', () => {
  const peak = (/** @type {string} */ s) =>
    cloudValue(ROW[s].P) * silhouette(Math.max(...ROW[s].n));
  const old = 1 - Math.exp(-(ROW.Na.P ** 0.7));
  assert.ok(old < 0.08, `the old tone map: ${old}`);
  assert.ok(peak('Na') >= 0.45, `Na ${peak('Na')}`);
  assert.ok(peak('Na') < 0.6 * peak('F'), `less intense than F: ${peak('Na')} vs ${peak('F')}`);
  assert.ok(silhouette(Math.max(...ROW.Na.n)) > 0.9, 'as opaque as any atom at its own peak');
  // Orbitals_Mode gives its lobes the same per-atom value.
  const v = (/** @type {string} */ s) => atomValue({ Z: Z(s), symbol: s, q: 0 }, DEFAULT_EXPOSURE);
  assert.ok(Math.abs(v('Na') - cloudValue(ROW.Na.P)) < 1e-3 && v('Na') < v('F'));
});

test('a bond term moves normalised density between its atoms: the total is unchanged', () => {
  const atoms = /** @type {[string, number, number, number][]} */ ([
    ['O', 2000, 2000, -0.8],
    ['H', 2096, 2000, 0.4],
    ['H', 1976, 2093, 0.4],
  ]);
  const mass = (/** @type {{ data: Float32Array, count: number }} */ r) => {
    let t = 0;
    for (let b = 0; b < r.count * INST_FLOATS; b += INST_FLOATS)
      t +=
        r.data[b + 6] *
        Math.hypot(r.data[b + 2], r.data[b + 3]) *
        Math.hypot(r.data[b + 4], r.data[b + 5]);
    return t;
  };
  const opts = { mode: 'density', display: true, minVarPx: 0 };
  const bonded = buildInstances(
    snapshot(atoms, [
      [0, 1],
      [0, 2],
    ]),
    VIEW,
    opts,
  );
  const free = buildInstances(snapshot(atoms), VIEW, opts);
  assert.ok(bonded.count === free.count + 2, 'two bond terms');
  assert.ok(Math.abs(mass(bonded) / mass(free) - 1) < 1e-4, `${mass(bonded)} vs ${mass(free)}`);
});
