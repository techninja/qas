/**
 * T24 strict water formation (task 24.1, Req 12.2, 12.7, 12.8, 19.11, 22.29).
 * Split from experiments.js.
 * @module scripts/validate/tests/experimentsT24
 */
import { block } from '../matrixTests.js';
import { SPARK_D, n } from './experimentsHelpers.js';
import { T24_DEFS } from './reactionDefs.js';
import { useProposed } from './reactionYield.js';
import { checkT24Proposed, t24ProposedMatrix } from './experimentsT24Proposed.js';

/** @typedef {Record<string, any>} Row */
/** @typedef {{ pass: boolean, metrics: Record<string, unknown>, expected: Record<string, unknown>, detail?: string }} Result */
/**
 * Scenes of T24: the 24-atom `knallgas` and `knallgas_3d_ign`, the photolysis
 * variant of the 192-atom `knallgas_3d` (realism-expansion task 3.4). The
 * `knallgas_3d` row was dropped by the T24 `definition` Threshold_Update
 * approved 2026-11-24 (`UPGRADE_TODO.md`); the scene stays in the catalog.
 */
export const T24_SCENES = ['knallgas', 'knallgas_3d_ign'];
/** Seed offsets of T24, as listed values (the registry counts listed values). */
export const T24_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Pass fraction k of the stoichiometric H2O maximum. */
export const T24_FRACTION = 0.5;
/** Frames after the spark of the T24 window; products are read at its end. */
export const T24_WINDOW = Object.freeze([2500, 3000]);
/** Element counts of a formula such as `H2O` or `HO2`. @param {string} f */
export function parseFormula(f) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const [, el, k] of f.matchAll(/([A-Z][a-z]?)(\d*)/g))
    out[el] = (out[el] ?? 0) + Number(k || 1);
  return out;
}
/**
 * Element counts of the row's scene: `atoms.init` when present, else the sum
 * over `products` (atoms are conserved, every atom is in one product).
 * @param {Row} row
 */
export function composition(row) {
  /** @type {Record<string, number>} */
  const out = {};
  const init = row.atoms?.init;
  if (Array.isArray(init) && init.length) {
    for (const a of init) out[a.el] = (out[a.el] ?? 0) + 1;
    return out;
  }
  for (const [f, c] of Object.entries(row.products ?? {}))
    for (const [el, k] of Object.entries(parseFormula(f))) out[el] = (out[el] ?? 0) + k * Number(c);
  return out;
}
/** Stoichiometric H2O maximum of 2H₂ + O₂ → 2H₂O: min(⌊H/2⌋, O). @param {Record<string, number>} comp */
export const waterMax = (comp) => Math.min(Math.floor(n(comp, 'H') / 2), n(comp, 'O'));
/** Required H2O count: ⌈k · max⌉ (4 of 8 for `knallgas`). @param {number} max */
export const waterNeed = (max) => Math.ceil(T24_FRACTION * max);
/** Matrix of the T24 definition in force today: one block over scenes × seeds. */
export const T24_MATRIX = Object.freeze([
  block(
    'run',
    { scene: T24_SCENES, frames: T24_WINDOW[1] + SPARK_D, spark: SPARK_D, seed: T24_SEEDS },
    { detail: ['atoms'] },
  ),
]);
/**
 * T24 definition: one block over scenes × seeds; every row must pass. The
 * proposed task 5.40 definition (`experimentsT24Proposed.js`) replaces the
 * matrix and the check once its `definition` row is approved, or under
 * `--proposed`; `md` defaults to `UPGRADE_TODO.md`.
 */
export const T24 = {
  id: 'T24',
  name: 'water-formation',
  kind: /** @type {const} */ ('target'),
  expected_products: 'H2O',
  /** @param {{ proposed?: boolean }} [ctx] @param {string} [md] */
  matrix: (ctx, md) => (useProposed(T24_DEFS[0], ctx, md) ? t24ProposedMatrix() : T24_MATRIX),
  /** @param {Row[]} rows @param {{ proposed?: boolean }} [ctx] @param {string} [md] */
  check(rows, ctx, md) {
    return useProposed(T24_DEFS[0], ctx, md) ? checkT24Proposed(rows) : checkT24Old(rows);
  },
};
/** T24 check of the definition in force today. @param {Row[]} rows */
function checkT24Old(rows) {
    const runs = rows.filter((r) => r.block === 'run');
    const expected = {
      h2o: `>= ${T24_FRACTION * 100}% of min(H/2, O) on every seed, at frame ${T24_WINDOW[1]} after the spark`,
    };
    if (!runs.length)
      return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
    /** @type {Record<string, number>} */
    const h2o = {};
    /** @type {Record<string, Record<string, number>>} */
    const products = {};
    const fails = [];
    const need = {};
    runs.forEach((r) => {
      const key = `${r.scene}@seed=${r.seed}`;
      const got = n(r.products, 'H2O'),
        req = waterNeed(waterMax(composition(r)));
      h2o[key] = got;
      products[key] = r.products ?? {};
      need[r.scene] = req;
      if (r.status !== 'ok' || Number(r.overflow) > 0)
        fails.push(`${key}: status ${r.status}, overflow ${r.overflow}`);
      else if (!(req > 0 && got >= req)) fails.push(`${key}: H2O ${got} < ${req}`);
    });
    const fmt = (/** @type {Record<string, unknown>} */ m) =>
      Object.entries(m)
        .map(([k, v]) => `${k}:${v}`)
        .join(' ');
    const prod = Object.entries(products)
      .map(([k, p]) => `${k} {${fmt(p)}}`)
      .join('; ');
    return {
      pass: fails.length === 0,
      metrics: {
        h2o: fmt(h2o),
        h2o_min: Math.min(...Object.values(h2o)),
        need: fmt(need),
      },
      expected,
      detail: [
        fails.length ? `FAIL ${fails.join('; ')}` : 'all seeds pass',
        `products ${prod}`,
      ].join(' | '),
    };
}
