/**
 * Orbital_Fit_Builder (canvas-first-ui task 21.1; Req 30.3, 30.5, 30.6):
 * fresh fits reproduce the committed modules within a last-place coefficient
 * tolerance (the 1s shape, three Density_Mode fits, and the n* = 2 p_z by
 * EM and Adam, the seeded path), and every element's mixtures in pm, checked
 * against the analytic |ψ|² of its own Slater Z_eff, keep the error at the stored value
 * and under the Orbital_Fit_Bound. The full byte-for-byte check of every
 * module is `node scripts/orbitals/fitOrbitals.js --check`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { ELEMENTS } from '#data/elements.js';
import { valenceShell } from '#sim/splat/slaterRules.js';
import { DENSITY_FITS, ORBITAL_FIT_BOUND, ORBITAL_SHAPES } from '#sim/splat/orbitalFits.js';
import { HYBRIDS, hybridFit, orbitalFit, shellUnit } from '#sim/splat/orbitalFitLookup.js';
import { FIT_GRID, SHAPE_DIGITS, buildDensity, target } from './build.js';
import { roundMixture } from './emit.js';
import { assertFitCoefficients } from './fitAssertions.js';
import { mixtureError } from './fitShape.js';
import { sample, sphereGrid } from './grid.js';
import { HYBRID_ROTATIONS, fitPz, sShape } from './shapes.js';

const FORMS = { 0: ['s'], 1: ['pz', 'px', 'py'], 2: ['dz2', 'dxz', 'dyz', 'dxy', 'dx2y2'] };

/** Reduced-unit grid of n* scaled to pm by `u`. @param {number} ns @param {number} u */
function pmGrid(ns, u) {
  const g = sphereGrid(ns, FIT_GRID);
  return {
    X: g.X.map((v) => v * u),
    Y: g.Y.map((v) => v * u),
    Z: g.Z.map((v) => v * u),
    W: g.W.map((w) => w * u ** 3),
    rMax: g.rMax * u,
  };
}
/** Analytic |ψ|² in pm of a reduced target scaled by `u`. @param {(x: number, y: number, z: number) => number} psi @param {number} u */
const pmDensity =
  (psi, u) => (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    psi(x / u, y / u, z / u) ** 2 / u ** 3;

test('the 1s shape and the O, Fe and I Density_Mode fits rebuild within rounding tolerance', () => {
  assertFitCoefficients(
    roundMixture(sShape(1), SHAPE_DIGITS, 1),
    Array.from(ORBITAL_SHAPES[1].s.g),
    '1s shape',
  );
  for (const sym of ['O', 'Fe', 'I']) {
    const d = buildDensity(sym);
    assertFitCoefficients(d.w, DENSITY_FITS[sym].w, `${sym} weights`);
    assertFitCoefficients(d.sigma, DENSITY_FITS[sym].sigma, `${sym} widths`);
    assert.equal(Number(d.error.toFixed(4)), DENSITY_FITS[sym].error, `${sym} error`);
  }
});

test('the seeded EM + Adam fit of n* = 2 p_z rebuilds within rounding tolerance', () => {
  const pz = roundMixture(fitPz(2, sphereGrid(2, FIT_GRID)), SHAPE_DIGITS, 1);
  assertFitCoefficients(pz, Array.from(ORBITAL_SHAPES[2].pz.g), 'n* = 2 p_z');
});

test("every element's orbitals and hybrid lobes, in pm, keep their error under the bound", () => {
  for (const sym of EL_SYMBOLS) {
    const Z = ELEMENTS[sym].Z;
    for (const s of valenceShell(Z, 0)) {
      const u = shellUnit(s),
        grid = pmGrid(s.nStar, u);
      const check = (
        /** @type {string} */ label,
        /** @type {number[]} */ g,
        psi,
        /** @type {number} */ stored,
      ) => {
        const e = mixtureError(grid, sample(grid, pmDensity(psi, u)), g);
        assert.ok(e <= ORBITAL_FIT_BOUND, `${sym} ${label}: ${e}`);
        assert.ok(Math.abs(e - stored) < 0.005, `${sym} ${label}: ${e} vs stored ${stored}`);
      };
      for (const form of FORMS[s.l] ?? [])
        check(
          form,
          orbitalFit(Z, form),
          target(s.nStar, form),
          ORBITAL_SHAPES[s.nStar][form].error,
        );
      if (s.l !== 0 || s.nStar === 1) continue;
      for (const kind of HYBRIDS)
        hybridFit(Z, kind).lobes.forEach((g, k) =>
          check(
            `${kind}[${k}]`,
            g,
            target(s.nStar, kind, HYBRID_ROTATIONS[kind][k]),
            ORBITAL_SHAPES[s.nStar][kind].lobes[k].error,
          ),
        );
    }
  }
});
