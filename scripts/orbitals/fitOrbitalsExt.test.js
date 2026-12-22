/**
 * Orbital_Fit_Builder extension (subatomic-expansion task 11.9; Req 29.3,
 * 29.5, 29.7): fresh fits reproduce the committed extension modules within
 * a last-place coefficient tolerance (the n* = 4.2 s shape, the five
 * Density_Mode fits, and the n* = 4.2 p_z by EM and Adam, the seeded path);
 * every extension fit is within the Orbital_Fit_Bound, with the worst of each family as stored and no form that
 * `orbitalFits.js` already has; every valence subshell of Z 1–118 in every
 * charge state has a shape; and the new shapes scaled to the lightest and the
 * heaviest element that uses them, in pm, keep their stored error against
 * the analytic |ψ|² of that element's Slater Z_eff. The byte-for-byte check
 * of every module is `node scripts/orbitals/fitOrbitalsExt.js --check`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DISPLAY_ELEMENTS } from '#data/elementsDisplay.js';
import { valenceShell } from '#sim/splat/slaterRules.js';
import { DENSITY_FITS, ORBITAL_FIT_BOUND, ORBITAL_SHAPES } from '#sim/splat/orbitalFits.js';
import {
  DENSITY_FITS_EXT,
  ORBITAL_FIT_WORST_EXT,
  ORBITAL_SHAPES_EXT,
} from '#sim/splat/orbitalFitsExt.js';
import { shellUnit } from '#sim/splat/orbitalFitLookup.js';
import { GAUSS_STRIDE, transformMixture } from '#sim/splat/orbitalMixture.js';
import { FIT_GRID, SHAPE_DIGITS, buildDensity, target } from './build.js';
import { roundMixture } from './emit.js';
import { EXT_DENSITY } from './extModules.js';
import { assertFitCoefficients } from './fitAssertions.js';
import { mixtureError } from './fitShape.js';
import { sample, sphereGrid } from './grid.js';
import { HYBRID_ROTATIONS, fitPz, sShape } from './shapes.js';

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const FORMS = { 0: ['s'], 1: ['pz', 'px', 'py'], 2: ['dz2', 'dxz', 'dyz', 'dxy', 'dx2y2'] };
const family = (/** @type {string} */ f) =>
  f === 's' ? 's' : f[0] === 'p' ? 'p' : f[0] === 'd' ? 'd' : 'hybrid';
/** The shape of n* and form, committed or extension. @param {number} ns @param {string} form */
const shape = (ns, form) => ORBITAL_SHAPES[ns]?.[form] ?? ORBITAL_SHAPES_EXT[ns]?.[form];

test('the n* = 4.2 s shape and the He, Li, Be, B and Ne Density_Mode fits rebuild within rounding tolerance', () => {
  assertFitCoefficients(
    roundMixture(sShape(4.2), SHAPE_DIGITS, 1),
    ORBITAL_SHAPES_EXT[4.2].s.g,
    'n* = 4.2 s',
  );
  assert.deepEqual(Object.keys(DENSITY_FITS_EXT), Object.keys(DISPLAY_ELEMENTS));
  for (const [sym, Z] of Object.entries(EXT_DENSITY)) {
    assert.equal(Z, DISPLAY_ELEMENTS[sym].Z, `${sym} Z`);
    const d = buildDensity(sym, Z);
    assertFitCoefficients(d.w, DENSITY_FITS_EXT[sym].w, `${sym} weights`);
    assertFitCoefficients(d.sigma, DENSITY_FITS_EXT[sym].sigma, `${sym} widths`);
    assert.equal(Number(d.error.toFixed(4)), DENSITY_FITS_EXT[sym].error, `${sym} error`);
    const valence = valenceShell(Z, 0).reduce((t, s) => t + s.e, 0);
    assert.equal(DENSITY_FITS_EXT[sym].valence, valence, `${sym} valence`);
    const w = DENSITY_FITS_EXT[sym].w.reduce((t, v) => t + v, 0);
    assert.ok(Math.abs(w - valence) < 1e-9, `${sym} weights add up to ${valence}: ${w}`);
  }
});

test('the seeded EM + Adam fit of n* = 4.2 p_z rebuilds within rounding tolerance', () => {
  const pz = roundMixture(fitPz(4.2, sphereGrid(4.2, FIT_GRID)), SHAPE_DIGITS, 1);
  assertFitCoefficients(pz, ORBITAL_SHAPES_EXT[4.2].pz.g, 'n* = 4.2 p_z');
});

test('every extension fit is within the bound, new, and the worst of its family as stored', () => {
  /** @type {Record<string, number>} */
  const worst = { s: 0, p: 0, hybrid: 0, d: 0, density: 0 };
  for (const [ns, set] of Object.entries(ORBITAL_SHAPES_EXT))
    for (const [form, v] of Object.entries(set)) {
      assert.equal(ORBITAL_SHAPES[ns]?.[form], undefined, `n*=${ns} ${form} is committed already`);
      for (const f of 'lobes' in v ? v.lobes : [v]) {
        const n = f.g.length / GAUSS_STRIDE;
        assert.ok(f.error <= ORBITAL_FIT_BOUND, `n*=${ns} ${form}: ${f.error}`);
        assert.ok(n >= 4 && n <= 16, `n*=${ns} ${form}: ${n} Gaussians`);
        worst[family(form)] = Math.max(worst[family(form)], f.error);
      }
    }
  for (const [sym, d] of Object.entries(DENSITY_FITS_EXT)) {
    assert.equal(DENSITY_FITS[sym], undefined, `${sym} density is committed already`);
    assert.ok(d.error <= ORBITAL_FIT_BOUND, `${sym} density: ${d.error}`);
    worst.density = Math.max(worst.density, d.error);
  }
  assert.deepEqual(worst, ORBITAL_FIT_WORST_EXT);
});

test('every valence subshell of Z 1–118 in every charge state from +Z−1 to −2 has a shape', () => {
  for (let Z = 1; Z <= 118; Z++)
    for (let q = Z - 1; q >= -2; q--)
      for (const s of valenceShell(Z, q)) {
        const at = `Z=${Z} q=${q} n=${s.n} l=${s.l} (n*=${s.nStar})`;
        for (const form of FORMS[s.l] ?? ['s']) assert.ok(shape(s.nStar, form), `${at} ${form}`);
        if (s.l === 0 && s.nStar > 1)
          for (const kind of Object.keys(HYBRID_ROTATIONS))
            assert.ok(shape(s.nStar, kind)?.lobes, `${at} ${kind}`);
      }
});

test('the new shapes in pm, at the lightest and heaviest element using them, keep their error', () => {
  /** @type {Map<string, { Z: number, s: any }[]>} */
  const uses = new Map();
  for (let Z = 1; Z <= 118; Z++)
    for (const s of valenceShell(Z, 0)) {
      const key = `${s.nStar}|${s.l}`;
      if (s.l < 3 && ORBITAL_SHAPES_EXT[s.nStar]?.[FORMS[s.l][0]])
        uses.set(key, [...(uses.get(key) ?? []), { Z, s }]);
    }
  assert.deepEqual([...uses.keys()].sort(), ['3.7|2', '4.2|0', '4.2|1', '4.2|2', '4|2']);
  for (const list of uses.values())
    for (const { Z, s } of [list[0], list.at(-1)]) {
      const u = shellUnit(s),
        g = sphereGrid(s.nStar, FIT_GRID);
      const grid = { ...g, X: g.X.map((v) => v * u), Y: g.Y.map((v) => v * u) };
      Object.assign(grid, { Z: g.Z.map((v) => v * u), W: g.W.map((w) => w * u ** 3) });
      const check = (
        /** @type {string} */ label,
        /** @type {{ error: number, g: number[] }} */ fit,
        /** @type {(x: number, y: number, z: number) => number} */ psi,
      ) => {
        const rho = sample(grid, (x, y, z) => psi(x / u, y / u, z / u) ** 2 / u ** 3);
        const e = mixtureError(grid, rho, transformMixture(fit.g, I, u));
        assert.ok(e <= ORBITAL_FIT_BOUND, `Z=${Z} ${label}: ${e}`);
        assert.ok(Math.abs(e - fit.error) < 0.005, `Z=${Z} ${label}: ${e} vs ${fit.error}`);
      };
      const set = ORBITAL_SHAPES_EXT[s.nStar];
      for (const form of FORMS[s.l]) check(form, set[form], target(s.nStar, form));
      if (s.l === 0)
        for (const [kind, Rs] of Object.entries(HYBRID_ROTATIONS))
          set[kind].lobes.forEach((/** @type {any} */ l, /** @type {number} */ k) =>
            check(`${kind}[${k}]`, l, target(s.nStar, kind, Rs[k])),
          );
    }
});
