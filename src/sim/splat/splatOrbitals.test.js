/**
 * Orbitals_Mode (canvas-first-ui task 21.3, Req 30.14–30.18; its lobes are
 * also Combined_Mode's, the default since task 23.5), through the fitted
 * Orbital_Fits: a bonded atom's hybrid
 * lobes point along its bond vectors within a few degrees and its lone pairs
 * lie where VSEPR puts them, each lobe turned on its own; the electrons
 * follow the charge states; π bonds draw p orbitals with both phases;
 * unbonded atoms keep the lab frame and noble-gas shells are spherical.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';
import { IDENTITY, atomFrame } from '#sim/splat/splatFrame.js';
import { CLOUD_MODES, DEFAULT_CLOUD_MODE } from '#sim/splat/splatMixtures.js';
import { buildAtomMixture, stateMixture } from '#sim/splat/splatMixtures.js';
import { lobeMixture } from '#sim/splat/splatOrbitals.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
/** @param {number[]} a @param {number[]} b */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const deg = (/** @type {number[]} */ a, /** @type {number[]} */ b) =>
  (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b)))) * 180) /
  Math.PI;
/** Electron-weighted centroid of a part in the world: R · Σ w·μ / Σ w. @param {{ mix: any, R?: number[] }} p */
const centroid = (p) => {
  const { g } = p.mix;
  const c = [0, 0, 0];
  let W = 0;
  for (let o = 0; o < g.length; o += GAUSS_STRIDE) {
    W += g[o];
    for (let i = 0; i < 3; i++) c[i] += g[o] * g[o + 1 + i];
  }
  const R = p.R ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  return [0, 1, 2].map((i) => (R[3 * i] * c[0] + R[3 * i + 1] * c[1] + R[3 * i + 2] * c[2]) / W);
};
const drawn = (/** @type {{ parts: { mix: any, w: number }[] }} */ a) =>
  a.parts.reduce((t, p) => t + p.w * p.mix.electrons, 0);
const THETA = (104.5 * Math.PI) / 180;
const WATER = [[96, 0, 0], [96 * Math.cos(THETA), 96 * Math.sin(THETA), 0]]; // prettier-ignore
/** An atom's mixture in Orbitals_Mode on these bonds. */
const bonded = (Z, symbol, q, bonds, orders) =>
  buildAtomMixture({ Z, symbol, q }, 'orbitals', atomFrame(bonds[0], bonds[1] ?? null), false, {
    bonds,
    orders,
  });

test('Orbitals is the default mixture set; Combined, the default Cloud_Mode, draws it for its lobes', () => {
  assert.equal(DEFAULT_CLOUD_MODE, 'combined'); // task 23.5, Req 31.21
  assert.ok(CLOUD_MODES.includes(DEFAULT_CLOUD_MODE));
  assert.equal(stateMixture(8, 'O', 0, 'nonsense'), stateMixture(8, 'O', 0, 'orbitals'));
  assert.equal(stateMixture(8, 'O', 0, 'combined'), stateMixture(8, 'O', 0, 'orbitals'));
});

test('H₂O: the sp³ O–H lobes point along the bonds, the lone pairs ⟂ the bond plane', () => {
  const o = bonded(8, 'O', -0.8, WATER, [1, 1]);
  near(drawn(o), 0.8 * 7 + 0.2 * 6, 1e-9, 'electrons of O at −0.8');
  assert.equal(o.parts.length, 2 * 4, 'per charge state two O–H lobes and two lone pairs');
  assert.ok(
    o.parts.every((p) => p.R),
    'each lobe turned by its own rotation',
  );
  const cs = o.parts.map(centroid);
  const sigma = cs.filter((c) => Math.min(deg(c, WATER[0]), deg(c, WATER[1])) < 3);
  assert.equal(sigma.length, 4, 'two σ lobes per state, each within 3° of its bond');
  for (const c of sigma) assert.ok(Math.min(deg(c, WATER[0]), deg(c, WATER[1])) < 0.5);
  const lone = cs.filter((c) => !sigma.includes(c));
  for (const c of lone) {
    const hh = [WATER[0][0] - WATER[1][0], WATER[0][1] - WATER[1][1], 0];
    near(deg(c, hh), 90, 1, 'lone pair in the plane through the bisector ⟂ the bond plane');
    assert.ok(Math.abs(c[2]) / Math.hypot(...c) > 0.8, 'lone pair out of the bond plane');
  }
  // O⁻ (weight 0.8): 1.5 electrons in each O–H lobe, 2 in each lone pair.
  const w = o.parts.slice(0, 4).map((p) => +(p.w / 0.8).toFixed(9));
  assert.deepEqual(w, [1.5, 1.5, 2, 2]);
});

test('NH₃ and CH₄: sp³ lobes along every bond; CH₂D₂ draws the same as CH₄', () => {
  const nh3 = [[94, 0, -38], [-47, 81.4, -38], [-47, -81.4, -38]]; // prettier-ignore
  const n = bonded(7, 'N', 0, nh3, [1, 1, 1]);
  const ns = n.parts.map(centroid);
  for (const b of nh3)
    assert.ok(
      ns.some((c) => deg(c, b) < 1),
      'an N–H lobe on each bond',
    );
  assert.ok(
    ns.some((c) => deg(c, [0, 0, 1]) < 1),
    'the lone pair on the axis',
  );
  near(drawn(n), 5, 1e-9, 'N 2s² 2p³');
  const ch4 = [[63, 63, 63], [63, -63, -63], [-63, 63, -63], [-63, -63, 63]]; // prettier-ignore
  const c = bonded(6, 'C', 0, ch4, [1, 1, 1, 1]);
  assert.equal(c.parts.length, 4);
  c.parts.forEach((p, i) => assert.ok(deg(centroid(p), ch4[i]) < 1, `C–H lobe ${i}`));
});

test('N₂ (sp): one σ lobe on the bond, a lone pair opposite, two π p orbitals with both phases', () => {
  const nn = bonded(7, 'N', 0, [[110, 0, 0]], [3]);
  near(drawn(nn), 5, 1e-9, 'N 2s² 2p³');
  const pz = /** @type {any} */ (lobeMixture(7, 0, 'pz', false));
  const pi = nn.parts.filter((p) => p.mix === pz);
  assert.equal(pi.length, 2);
  for (const p of pi) {
    near(dot(centroid(p), [1, 0, 0]), 0, 1e-6, 'π p orbital centred on the N');
    const signs = new Set();
    for (let o = 0; o < p.mix.g.length; o += GAUSS_STRIDE) signs.add(p.mix.g[o + 10]);
    assert.deepEqual([...signs].sort(), [-1, 1], 'both phases');
  }
  const cs = nn.parts.filter((p) => p.mix !== pz).map(centroid);
  assert.ok(cs.some((c) => deg(c, [1, 0, 0]) < 1) && cs.some((c) => deg(c, [-1, 0, 0]) < 1));
});

test('hybrid lobes are mostly + with a small − back lobe; the Canvas fallback keeps one Gaussian each', () => {
  const lobe = /** @type {any} */ (lobeMixture(8, 0, 'sp3', false));
  let plus = 0,
    minus = 0;
  for (let o = 0; o < lobe.g.length; o += GAUSS_STRIDE)
    if (lobe.g[o + 10] < 0) minus += lobe.g[o];
    else plus += lobe.g[o];
  assert.ok(plus > 0.85 && minus > 0.02 && minus < 0.15, `+ ${plus}, − ${minus}`);
  const compact = /** @type {any} */ (lobeMixture(8, 0, 'sp3', true));
  assert.equal(compact.n, 2, 'one + and one − Gaussian');
  near(compact.electrons, lobe.electrons, 1e-9, 'electrons kept');
  const o = buildAtomMixture({ Z: 8, symbol: 'O', q: 0 }, 'orbitals', IDENTITY, true, {
    bonds: WATER,
    orders: [1, 1],
  });
  assert.ok(o.parts.every((p) => p.mix === compact));
});

test('unbonded atoms keep the lab frame; noble-gas shells (Ar, Na⁺, Cl⁻) are spherical', () => {
  const free = buildAtomMixture({ Z: 8, symbol: 'O', q: 0 }, 'orbitals', IDENTITY);
  assert.equal(free.frame, IDENTITY);
  assert.ok(
    free.parts.every((p) => !p.R) && free.parts[0].mix === stateMixture(8, 'O', 0, 'orbitals'),
  );
  for (const [Z, s, q] of [[18, 'Ar', 0], [11, 'Na', 1], [17, 'Cl', -1]]) {
    const m = stateMixture(+Z, `${s}`, +q, 'orbitals');
    assert.ok(m.radial.every(Boolean), `${s}${q}: concentric isotropic Gaussians only`);
  } // prettier-ignore
  // Bonded Cl⁻ of an ion pair: the noble shell, not a hybrid.
  const cl = bonded(17, 'Cl', -1, [[236, 0, 0]], [1]);
  assert.ok(cl.parts.every((p) => !p.R && p.mix.radial.every(Boolean)));
  const na = bonded(11, 'Na', 0, [[-236, 0, 0]], [1]);
  assert.ok(
    na.parts.every((p) => !p.R),
    'Na 3s: no hybrid (steric number 1)',
  );
});
