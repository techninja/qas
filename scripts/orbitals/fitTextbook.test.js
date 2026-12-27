/**
 * Textbook_Lobe fit builder (canvas-first-ui task 25.1; Req 32.7): a fresh
 * seeded fit of the textbook p_z rebuilds the committed shape within a
 * last-place coefficient tolerance, every committed textbook fit is at or
 * below the Orbital_Fit_Bound with the worst of each shape family as stored,
 * and every element's textbook lobes in pm, from the lookup, keep that error against the
 * analytic textbook density at the element's own ⟨r⟩. The byte-for-byte check
 * of every module is `node scripts/orbitals/fitTextbook.js --check`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { ELEMENTS } from '#data/elements.js';
import { A0_PM, valenceShell } from '#sim/splat/slaterRules.js';
import { ORBITAL_FIT_BOUND } from '#sim/splat/orbitalFits.js';
import { TEXTBOOK_FIT_WORST, TEXTBOOK_SHAPES } from '#sim/splat/orbitalTextbookFits.js';
import { HYBRIDS, hybridFit, orbitalFit } from '#sim/splat/orbitalFitLookup.js';
import { SHAPE_DIGITS, target } from './build.js';
import { roundMixture } from './emit.js';
import { assertFitCoefficients } from './fitAssertions.js';
import { mixtureError } from './fitShape.js';
import { sample, sphereGrid } from './grid.js';
import { HYBRID_ROTATIONS, fitPz } from './shapes.js';
import { TEXTBOOK_AMP, TEXTBOOK_ERROR_GRID, TEXTBOOK_FIT_GRID } from './textbook.js';

const FORMS = { 1: ['pz', 'px', 'py'], 2: ['dz2', 'dxz', 'dyz', 'dxy', 'dx2y2'] };
const family = (/** @type {string} */ f) => (f[0] === 'p' ? 'p' : f[0] === 'd' ? 'd' : 'hybrid');

test('the seeded EM + Adam fit of the textbook p_z rebuilds within rounding tolerance', () => {
  const g = fitPz(1, sphereGrid(1, TEXTBOOK_FIT_GRID), TEXTBOOK_AMP);
  assertFitCoefficients(
    roundMixture(g, SHAPE_DIGITS, 1),
    Array.from(TEXTBOOK_SHAPES.pz.g),
    'textbook p_z',
  );
});

test('every textbook fit is at or below the Orbital_Fit_Bound, the worst of each family as stored', () => {
  /** @type {Record<string, number>} */
  const worst = { p: 0, hybrid: 0, d: 0 };
  for (const [form, v] of Object.entries(TEXTBOOK_SHAPES))
    for (const f of 'lobes' in v ? v.lobes : [v]) {
      assert.ok(f.error <= ORBITAL_FIT_BOUND, `${form}: ${f.error}`);
      worst[family(form)] = Math.max(worst[family(form)], f.error);
    }
  assert.deepEqual(worst, TEXTBOOK_FIT_WORST);
  assert.ok(!('s' in TEXTBOOK_SHAPES), 'an s keeps its faithful fit');
});

test("every element's textbook lobes, in pm at its own ⟨r⟩, keep their error under the bound", () => {
  const unit = sphereGrid(1, TEXTBOOK_ERROR_GRID); // the grid the stored errors were measured on
  for (const sym of EL_SYMBOLS) {
    const Z = ELEMENTS[sym].Z;
    for (const s of valenceShell(Z, 0)) {
      const u = s.meanA0 * A0_PM; // the subshell's ⟨r⟩, pm: the textbook unit of length
      const grid = { ...unit, X: unit.X.map((v) => v * u), Y: unit.Y.map((v) => v * u) };
      Object.assign(grid, { Z: unit.Z.map((v) => v * u), W: unit.W.map((w) => w * u ** 3) });
      const check = (
        /** @type {string} */ label,
        /** @type {number[] | null} */ g,
        /** @type {(x: number, y: number, z: number) => number} */ psi,
        /** @type {number} */ stored,
      ) => {
        assert.ok(g, `${sym} ${label}: no textbook mixture`);
        const rho = sample(grid, (x, y, z) => psi(x / u, y / u, z / u) ** 2 / u ** 3);
        const e = mixtureError(grid, rho, g);
        assert.ok(e <= ORBITAL_FIT_BOUND, `${sym} ${label}: ${e}`);
        assert.ok(Math.abs(e - stored) < 0.005, `${sym} ${label}: ${e} vs stored ${stored}`);
      };
      for (const form of FORMS[s.l] ?? []) {
        const t = target(1, form, undefined, TEXTBOOK_AMP);
        check(form, orbitalFit(Z, form, 0, 'textbook'), t, TEXTBOOK_SHAPES[form].error);
      }
      if (s.l !== 0 || s.nStar === 1) continue;
      for (const kind of HYBRIDS)
        hybridFit(Z, kind, 0, 'textbook')?.lobes.forEach((g, k) =>
          check(
            `${kind}[${k}]`,
            g,
            target(1, kind, HYBRID_ROTATIONS[kind][k], TEXTBOOK_AMP),
            TEXTBOOK_SHAPES[kind].lobes[k].error,
          ),
        );
    }
  }
});
