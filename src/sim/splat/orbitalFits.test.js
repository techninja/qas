/**
 * Orbital_Fits (canvas-first-ui task 21.1, Property 19; Req 30.2, 30.3,
 * 30.6): over every Element_Table element and orbital/hybrid, the committed
 * fits stay within the Orbital_Fit_Bound with 4–16 Gaussians, each mixture
 * integrates to its electron count, and the p and hybrid lobes are rotations
 * of one another (p_x, p_y from p_z; sp³ lobes at the tetrahedral angle).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { ELEMENTS } from '#data/elements.js';
import { valenceShell } from '#sim/splat/slaterRules.js';
import {
  DENSITY_FITS,
  ORBITAL_FIT_BOUND,
  ORBITAL_FIT_WORST,
  ORBITAL_SHAPES,
} from '#sim/splat/orbitalFits.js';
import {
  HYBRIDS,
  atomOrbitals,
  densityFit,
  hybridFit,
  orbitalFit,
} from '#sim/splat/orbitalFitLookup.js';
import {
  GAUSS_STRIDE,
  axisRotation as rot,
  matMul,
  mixtureAt,
  mixtureWeight,
  prepareMixture,
  transformMixture,
} from '#sim/splat/orbitalMixture.js';

const ZS = EL_SYMBOLS.map((s) => ELEMENTS[s].Z);
const TETRA = (Math.acos(-1 / 3) * 180) / Math.PI;
/** Degrees a fitted lobe's weighted mean may sit off its ideal axis. */
const AXIS_TOL = 1;
const count = (/** @type {ArrayLike<number>} */ g) => g.length / GAUSS_STRIDE;
const near = (
  /** @type {number} */ a,
  /** @type {number} */ b,
  /** @type {number} */ tol,
  /** @type {string} */ msg,
) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
/** Every stored fit: [label, { error, g }]. */
const stored = Object.entries(ORBITAL_SHAPES).flatMap(([ns, set]) =>
  Object.entries(set).flatMap(([form, v]) =>
    v.lobes ? v.lobes.map((l, k) => [`n*=${ns} ${form}[${k}]`, l]) : [[`n*=${ns} ${form}`, v]],
  ),
);
/**
 * Same mixtures up to the stored rounding: each number within `rel` of the
 * largest of its kind (weights, mean components, covariance entries).
 */
function sameMixture(
  /** @type {ArrayLike<number>} */ a,
  /** @type {ArrayLike<number>} */ b,
  /** @type {string} */ msg,
  rel = 2e-3,
) {
  assert.equal(a.length, b.length, msg);
  const kind = (/** @type {number} */ j) => (j === 0 ? 0 : j < 4 ? 1 : j < 10 ? 2 : 3);
  const scale = [0, 0, 0, 1];
  for (let i = 0; i < b.length; i++)
    scale[kind(i % GAUSS_STRIDE)] = Math.max(scale[kind(i % GAUSS_STRIDE)], Math.abs(b[i]));
  for (let i = 0; i < a.length; i++)
    near(a[i], b[i], rel * scale[kind(i % GAUSS_STRIDE)], `${msg} [${i}]`);
}
/** Gaussians of one phase, in order. @param {ArrayLike<number>} g @param {number} phase */
function ofPhase(g, phase) {
  const out = [];
  for (let o = 0; o < g.length; o += GAUSS_STRIDE)
    if (g[o + 10] === phase) out.push(...Array.from(g).slice(o, o + GAUSS_STRIDE));
  return out;
}
/** Unit axis of a lobe: the weighted mean of its + phase Gaussians. @param {ArrayLike<number>} g */
function lobeAxis(g) {
  const m = [0, 0, 0];
  for (let o = 0; o < g.length; o += GAUSS_STRIDE)
    if (g[o + 10] > 0) for (let i = 0; i < 3; i++) m[i] += g[o] * g[o + 1 + i];
  const n = Math.hypot(...m);
  return m.map((v) => v / n);
}
const angle = (/** @type {number[]} */ a, /** @type {number[]} */ b) =>
  (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

test('every stored fit is within the Orbital_Fit_Bound with 4–16 Gaussians', () => {
  assert.ok(ORBITAL_FIT_BOUND > 0 && ORBITAL_FIT_BOUND <= 0.1);
  for (const [label, fit] of stored) {
    assert.ok(fit.error <= ORBITAL_FIT_BOUND, `${label}: error ${fit.error}`);
    assert.ok(count(fit.g) >= 4 && count(fit.g) <= 16, `${label}: ${count(fit.g)} Gaussians`);
  }
  for (const [sym, d] of Object.entries(DENSITY_FITS))
    assert.ok(d.error <= ORBITAL_FIT_BOUND, `${sym} density ${d.error}`);
  for (const [fam, e] of Object.entries(ORBITAL_FIT_WORST))
    assert.ok(e <= ORBITAL_FIT_BOUND, `${fam}: ${e}`);
});

test('every Gaussian has a positive-definite covariance and a ±1 phase', () => {
  for (const [label, fit] of stored)
    for (let o = 0; o < fit.g.length; o += GAUSS_STRIDE) {
      const [a, b, c, d, e, f] = Array.from(fit.g).slice(o + 4, o + 10);
      const det = a * (d * f - e * e) - b * (b * f - c * e) + c * (b * e - c * d);
      assert.ok(a > 0 && a * d - b * b > 0 && det > 0, `${label} Gaussian ${o / GAUSS_STRIDE}`);
      assert.ok(Math.abs(fit.g[o + 10]) === 1, label);
    }
});

test('each orbital and hybrid lobe is one electron; each density is the valence count', () => {
  for (const [i, Z] of ZS.entries()) {
    const sym = EL_SYMBOLS[i];
    const orbs = atomOrbitals(Z);
    assert.ok(orbs.length, sym);
    for (const o of orbs) {
      assert.ok(o.g, `${sym} ${o.form} is fitted`);
      near(mixtureWeight(o.g) * o.e, o.e, 1e-9, `${sym} ${o.form}`);
    }
    for (const kind of HYBRIDS) {
      const h = hybridFit(Z, kind);
      if (Z === 1) assert.equal(h, null);
      else h.lobes.forEach((g, k) => near(mixtureWeight(g), 1, 1e-9, `${sym} ${kind}[${k}]`));
    }
    const valence = valenceShell(Z, 0).reduce((t, s) => t + s.e, 0);
    near(mixtureWeight(densityFit(sym)), valence, 1e-9, `${sym} density`);
    const p = prepareMixture(densityFit(sym)),
      sig = DENSITY_FITS[sym].sigma;
    const peak = Math.max(
      ...Array.from({ length: 400 }, (_, j) => mixtureAt(p, (j * 4 * sig.at(-1)) / 400, 0, 0)),
    );
    for (let j = 0; j < 400; j++)
      assert.ok(
        mixtureAt(p, (j * 4 * sig.at(-1)) / 400, 0, 0) >= -0.01 * peak,
        `${sym} density ≥ 0`,
      );
  }
});

test('a fitted mixture integrates to its weight on a grid (O 2p_z, Fe 3d_z², H density)', () => {
  for (const [g, L] of [
    [orbitalFit(8, 'pz'), 260],
    [orbitalFit(26, 'dz2'), 420],
    [densityFit('H'), 300],
  ]) {
    const p = prepareMixture(g),
      n = 60,
      h = (2 * L) / n;
    let t = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        for (let k = 0; k < n; k++)
          t += mixtureAt(p, -L + (i + 0.5) * h, -L + (j + 0.5) * h, -L + (k + 0.5) * h);
    near(t * h ** 3, mixtureWeight(g), 2e-3, 'grid integral');
  }
});

test('p_x and p_y are p_z rotated, and the p_z lobes mirror each other', () => {
  for (const Z of ZS) {
    const pz = orbitalFit(Z, 'pz');
    if (!pz) continue;
    sameMixture(orbitalFit(Z, 'px'), transformMixture(pz, rot('y', 90)), `Z=${Z} px`);
    sameMixture(orbitalFit(Z, 'py'), transformMixture(pz, rot('x', -90)), `Z=${Z} py`);
    const mirror = transformMixture(ofPhase(pz, 1), [1, 0, 0, 0, 1, 0, 0, 0, -1], 1, -1);
    sameMixture(ofPhase(pz, -1), mirror, `Z=${Z} pz mirror`);
    assert.ok(angle(lobeAxis(pz), [0, 0, 1]) < AXIS_TOL, `Z=${Z} pz + lobe on +z`);
  }
});

test('hybrid lobes are rotations of lobe 0 at 180°, 120° and the tetrahedral 109.47°', () => {
  const R = {
    sp: [rot('y', 180)],
    sp2: [rot('y', 120), rot('y', 240)],
    sp3: [
      rot('y', TETRA),
      matMul(rot('z', 120), rot('y', TETRA)),
      matMul(rot('z', 240), rot('y', TETRA)),
    ],
  };
  const ideal = { sp: 180, sp2: 120, sp3: TETRA };
  for (const Z of ZS.filter((z) => z > 1))
    for (const kind of HYBRIDS) {
      const { dirs, lobes } = hybridFit(Z, kind);
      R[kind].forEach((Rk, k) =>
        sameMixture(lobes[k + 1], transformMixture(lobes[0], Rk), `Z=${Z} ${kind}[${k + 1}]`),
      );
      const axes = lobes.map(lobeAxis);
      axes.forEach((a, k) => assert.ok(angle(a, dirs[k]) < AXIS_TOL, `Z=${Z} ${kind}[${k}] axis`));
      for (let a = 0; a < axes.length; a++)
        for (let b = a + 1; b < axes.length; b++) {
          near(angle(dirs[a], dirs[b]), ideal[kind], 1e-3, `${kind} dirs ${a}-${b}`);
          near(angle(axes[a], axes[b]), ideal[kind], 2 * AXIS_TOL, `Z=${Z} ${kind} axes ${a}-${b}`);
        }
    }
});
