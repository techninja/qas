/**
 * Density_Mode promolecule (canvas-first-ui task 21.4, Req 30.20–30.22):
 * the column density the Splat_Renderer draws is the sum of the atoms'
 * fitted total valence densities plus the bond terms, in any order; a lone
 * atom draws its own fitted density; a bond term follows the bond order and
 * the covalency; and the electrons drawn are conserved.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { viewTransform, worldToScreen } from '#sim/renderTransform.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { densityFit } from '#sim/splat/orbitalFitLookup.js';
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';
import { cloudElectrons } from '#sim/splat/splatCharge.js';
import { BOND_CHARGE, bondSigma, bondTerms } from '#sim/splat/splatDensity.js';
import { IDENTITY } from '#sim/splat/splatFrame.js';
import { mahalanobis2 } from '#sim/splat/splatGradient.js';
import { bondOrders } from '#sim/splat/splatHybrid.js';
import { DEFAULT_EXPOSURE, INST_FLOATS, buildInstances } from '#sim/splat/splatInstances.js';
import { buildAtomMixture } from '#sim/splat/splatMixtures.js';
import { sceneOf } from '#sim/splat/splatScene.js';

const BOX = [2000, 1200, 600];
const VIEW = {
  xf: viewTransform({ width: 1000, height: 600 }, { ppm: 0.5, box: BOX, focus: [1000, 600, 0] }),
  radius: Infinity,
};
const SYMBOLS = ['H', 'C', 'N', 'O', 'F', 'Na', 'Cl'];
const Z_OF = { H: 1, C: 6, N: 7, O: 8, F: 9, Na: 11, Cl: 17 };
/** @typedef {[string, number, number, number]} Atom  symbol, x, y (pm), q */

/** Snapshot of atoms (ids 1…n, z 0) and bonds [i, j] (0-based). @param {Atom[]} atoms @param {number[][]} bonds */
function snapshot(atoms, bonds) {
  const a = new Float64Array(atoms.length * ATOM_STRIDE);
  atoms.forEach(([s, x, y, q], k) =>
    a.set([k + 1, EL_SYMBOLS.indexOf(s), 1, q, x, y, 0, 0, 0, 0, NaN], k * ATOM_STRIDE),
  );
  const b = new Float64Array(bonds.length * BOND_STRIDE);
  bonds.forEach(([i, j], k) => b.set([i + 1, j + 1, 400, 100, 2], k * BOND_STRIDE));
  return { nAtoms: atoms.length, atoms: a, nBonds: bonds.length, bonds: b };
}

/** The column density (e/pm²) the renderer's records draw at world (x, y). @param {{ data: Float32Array, count: number }} r */
const drawn = (r, /** @type {number} */ x, /** @type {number} */ y) => {
  const [sx, sy] = worldToScreen(VIEW.xf, x, y, 0);
  let t = 0;
  for (let i = 0; i < r.count; i++) {
    const b = i * INST_FLOATS;
    t += (r.data[b + 6] / DEFAULT_EXPOSURE) * Math.exp(-0.5 * mahalanobis2(r.data, b, sx, sy));
  }
  return t;
};
/** Column density of an isotropic Gaussian of `w` electrons, variance v, at distance² d2. */
const iso = (/** @type {number} */ w, /** @type {number} */ v, /** @type {number} */ d2) =>
  (w / (2 * Math.PI * v)) * Math.exp(-d2 / (2 * v));

/**
 * The promolecule at world (x, y), built here from its definition: Σ ρ_a, each atom's fitted total
 * valence density (its charge states), plus per bond term Δρ = w·(g_mid − f_a·ρ̂_a − f_b·ρ̂_b), ρ̂ = ρ/N.
 * @param {Atom[]} atoms @param {number[][]} bonds
 */
function promolecule(atoms, bonds) {
  const nb = sceneOf(snapshot(atoms, bonds), VIEW).nb;
  const ZQ = atoms.map(([s, , , q]) => ({ Z: Z_OF[s], q }));
  const t = bondTerms(
    ZQ,
    nb,
    bondOrders(
      ZQ.map((a) => a.Z),
      nb,
    ),
  );
  const rho = atoms.map(([s, ax, ay, q]) => {
    const am = buildAtomMixture({ Z: Z_OF[s], symbol: s, q }, 'density', IDENTITY);
    return (/** @type {number} */ x, /** @type {number} */ y) =>
      am.parts.reduce((sum, { mix, w }) => {
        for (let o = 0; o < mix.g.length; o += GAUSS_STRIDE)
          sum += iso(w * mix.g[o], mix.g[o + 4], (x - ax) ** 2 + (y - ay) ** 2);
        return sum;
      }, 0);
  });
  const N = ZQ.map((a) => cloudElectrons(a.Z, a.q));
  return {
    t,
    at: (/** @type {number} */ x, /** @type {number} */ y) => {
      let s = rho.reduce((sum, f) => sum + f(x, y), 0);
      for (const { a, b, w, fa } of t.bonds) {
        const [A, B] = [atoms[a], atoms[b]];
        const r = Math.hypot(B[1] - A[1], B[2] - A[2]);
        const [mx, my] = [(A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
        s += iso(w, bondSigma(r) ** 2, (x - mx) ** 2 + (y - my) ** 2);
        s -= w * ((fa * rho[a](x, y)) / N[a] + ((1 - fa) * rho[b](x, y)) / N[b]);
      }
      return s;
    },
  };
}
/** Sample points: every atom, every bond midpoint and a grid over the molecule. @param {Atom[]} atoms */
const samples = (atoms) => [
  ...atoms.map((a) => [a[1], a[2]]),
  ...atoms.flatMap((a, i) => atoms.slice(i + 1).map((b) => [(a[1] + b[1]) / 2, (a[2] + b[2]) / 2])),
  ...Array.from({ length: 25 }, (_, k) => [850 + 75 * (k % 5), 475 + 62.5 * Math.floor(k / 5)]),
];

const atomArb = fc.tuple(
  fc.constantFrom(...SYMBOLS),
  fc.double({ min: 880, max: 1120, noNaN: true }),
  fc.double({ min: 520, max: 680, noNaN: true }),
  fc.double({ min: -0.9, max: 0.9, noNaN: true }),
);

// Feature: canvas-first-ui, Property 20: Density mode is the promolecule sum of atomic densities
// **Validates: Requirements 30.20, 30.21**
describe('Property 20: Density mode is the promolecule sum of atomic densities', () => {
  test('the drawn field is Σ atomic densities + the bond terms, and conserves the electrons', () => {
    const arb = fc.array(atomArb, { minLength: 1, maxLength: 6 }).chain((atoms) =>
      fc.tuple(
        fc.constant(atoms),
        fc.uniqueArray(fc.tuple(fc.nat(atoms.length - 1), fc.nat(atoms.length - 1)), {
          maxLength: 8,
        }),
      ),
    );
    fc.assert(
      fc.property(arb, ([atoms, bonds]) => {
        const r = buildInstances(snapshot(atoms, bonds), VIEW, { mode: 'density', minVarPx: 0 });
        const ref = promolecule(atoms, bonds);
        const pts = samples(atoms).map(([x, y]) => [ref.at(x, y), drawn(r, x, y)]);
        const top = Math.max(...pts.map(([w]) => Math.abs(w)));
        for (const [want, got] of pts)
          assert.ok(Math.abs(got - want) <= 1e-4 * top, `${got} vs ${want}`);
        const N = atoms.map(([s, , , q]) => cloudElectrons(Z_OF[s], q));
        const kept = N.reduce((t, n, k) => t + n * ref.t.keep[k], 0);
        const given = ref.t.bonds.reduce((t, b) => t + b.w, 0);
        const all = N.reduce((t, n) => t + n, 0);
        assert.ok(Math.abs(kept + given - all) < 1e-9 * Math.max(1, all), 'electrons conserved');
      }),
      { numRuns: 100 },
    );
  });

  test('the drawn field does not depend on the order the atoms are summed in', () => {
    // A matching (each atom in at most one bond), so the Lewis orders do not depend on the order.
    const arb = fc.array(atomArb, { minLength: 2, maxLength: 6 }).chain((atoms) =>
      fc.tuple(
        fc.constant(atoms),
        fc.array(fc.boolean(), { minLength: 3, maxLength: 3 }),
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
          minLength: atoms.length,
          maxLength: atoms.length,
        }),
      ),
    );
    fc.assert(
      fc.property(arb, ([atoms, pair, keys]) => {
        const bonds = pair.flatMap((on, i) =>
          on && 2 * i + 1 < atoms.length ? [[2 * i, 2 * i + 1]] : [],
        );
        const order = atoms.map((_, k) => k).sort((a, b) => keys[a] - keys[b] || a - b);
        const at = order.map((k) => atoms[k]);
        const back = bonds.map(([i, j]) => [order.indexOf(i), order.indexOf(j)]);
        const opts = { mode: 'density', minVarPx: 0 };
        const r1 = buildInstances(snapshot(atoms, bonds), VIEW, opts);
        const f1 = samples(atoms).map(([x, y]) => drawn(r1, x, y));
        const r2 = buildInstances(snapshot(at, back), VIEW, opts);
        const f2 = samples(atoms).map(([x, y]) => drawn(r2, x, y));
        const top = Math.max(...f1.map(Math.abs));
        f1.forEach((v, i) => assert.ok(Math.abs(f2[i] - v) <= 1e-5 * top, `${f2[i]} vs ${v}`));
      }),
      { numRuns: 100 },
    );
  });
});

test('a lone atom draws its own fitted total valence density', () => {
  const r = buildInstances(snapshot([['O', 1000, 600, 0]], []), VIEW, {
    mode: 'density',
    minVarPx: 0,
  });
  const g = /** @type {number[]} */ (densityFit('O'));
  for (const d of [0, 15, 40, 80, 140]) {
    let want = 0;
    for (let o = 0; o < g.length; o += GAUSS_STRIDE) want += iso(g[o], g[o + 4], d * d);
    const got = drawn(r, 1000 + d, 600);
    assert.ok(Math.abs(got - want) <= 1e-5 * iso(6, 32.27 ** 2, 0), `${d} pm: ${got} vs ${want}`);
  }
});

test('a bond term follows the bond order and the covalency, and an ion pair has none', () => {
  /** Bond-term electrons of a diatomic. @param {number} za @param {number} zb @param {number} qa @param {number} qb */
  const term = (za, zb, qa, qb) => {
    const nb = [[1], [0]];
    const t = bondTerms(
      [
        { Z: za, q: qa },
        { Z: zb, q: qb },
      ],
      nb,
      bondOrders([za, zb], nb),
    );
    return t.bonds.reduce((s, b) => s + b.w, 0);
  };
  assert.ok(Math.abs(term(7, 7, 0, 0) - 3 * BOND_CHARGE) < 1e-12, 'N≡N: 3 × the single-bond term');
  assert.ok(Math.abs(term(8, 8, 0, 0) - 2 * BOND_CHARGE) < 1e-12, 'O=O: 2 ×');
  assert.ok(Math.abs(term(9, 9, 0, 0) - BOND_CHARGE) < 1e-12, 'F–F: 1 ×');
  assert.ok(Math.abs(term(8, 1, -0.8, 0.4) - BOND_CHARGE * 0.64) < 1e-12, 'O–H at Δq 1.2: × 0.64');
  assert.equal(term(11, 17, 1, -1), 0, 'Na⁺Cl⁻: no shared density');
  assert.equal(term(1, 9, 1, 0), 0, 'H⁺ draws no electrons, so its bond has no term');
});
