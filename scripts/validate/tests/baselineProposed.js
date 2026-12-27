/**
 * Proposed T5 and T9 definitions as multi-run Baseline_Tests (realism-
 * expansion task 5.40, `reactionDefs.js`): one `--molecules` single run per
 * seed +0..+5 (catalog grid seed 11 + k), checked by `checkYield`. The old
 * case stays in force until the `definition` row is approved; `--proposed`
 * applies the new one for measurement only.
 * @module scripts/validate/tests/baselineProposed
 */
import { parseMolecules } from '../parse.js';
import { readUpgradeTodo } from '../thresholdApprovals.js';
import { T5_DEF, T9_DEF } from './reactionDefs.js';
import { YIELD_SEEDS, checkYield, expectation, useProposed } from './reactionYield.js';

/** @typedef {import('./reactionYield.js').YieldDef} YieldDef */
/** @typedef {import('./baseline.js').BaselineCase} BaselineCase */

/** `grid_fill` layout seed of `knallgas` and `h2_f2` (`scenes.rs`, `Geometry::Grid{seed:11}`). */
export const GRID_SEED = 11;

/** Absolute seeds of the definition (+0..+5 from the catalog seed). */
export const seedsOf = () => YIELD_SEEDS.map((s) => GRID_SEED + Number(s));

/**
 * Single-run argvs of `def`: the ignited runs, then (with `control`) the
 * no-ignition runs over the same total frames. @param {YieldDef} def
 */
export function yieldArgvs(def) {
  const tail = (/** @type {number} */ s) => [
    '--bath',
    String(def.bath),
    '--seed',
    String(s),
    '--molecules',
  ];
  const photon = def.photon ? ['--photon', String(def.photon)] : [];
  const run = seedsOf().map((s) => [
    def.scene,
    String(def.frames),
    '--spark',
    ...photon,
    ...tail(s),
  ]);
  const ctl = seedsOf().map((s) => [def.scene, String(def.frames + def.spark), ...tail(s)]);
  return def.control ? [...run, ...ctl] : run;
}

/** Matrix_Row-like record of one single run. @param {string} stderr @param {number} seed */
const rowOf = (stderr, seed) => {
  const products = parseMolecules(String(stderr ?? ''));
  return products
    ? { seed, products, status: 'ok', overflow: 0 }
    : { seed, products: {}, status: 'error', error: 'no molecules line' };
};

/** `{k: v}` as `k=v` words. @param {Record<string, unknown>} o */
const words = (o) =>
  Object.entries(o)
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');

/**
 * Baseline_Test case of a yield definition (multi-run: `check(stdouts, stderrs)`).
 * @param {YieldDef} def @param {string} name @returns {BaselineCase}
 */
export function yieldCase(def, name) {
  const { floor } = expectation(def);
  const n = YIELD_SEEDS.length;
  return {
    id: def.id,
    name,
    args: yieldArgvs(def),
    expected: `${def.product} Σ${n} seeds ≥ ${floor} at ${def.bath} K, ${def.frames} frames after ignition`,
    check(_stdouts, stderrs) {
      const se = /** @type {string[]} */ (stderrs ?? []);
      const rows = seedsOf().map((s, i) => rowOf(se[i], s));
      const ctls = def.control ? seedsOf().map((s, i) => rowOf(se[n + i], s)) : [];
      const r = checkYield(def, rows, ctls);
      return { pass: r.pass, metric: words(r.metrics), expected: this.expected, detail: r.detail };
    },
  };
}

/** Proposed cases by test id. */
export const PROPOSED_CASES = Object.freeze({
  T5: { def: T5_DEF, make: () => yieldCase(T5_DEF, 'knallgas-water-yield') },
  T9: { def: T9_DEF, make: () => yieldCase(T9_DEF, 'h2f2-hf-yield') },
});

/**
 * The case in force for `ctx`: the proposed one under `--proposed` or with
 * its approval row, else `c` itself. @param {BaselineCase} c
 * @param {{ proposed?: boolean }} [ctx] @param {string} [md]
 */
export function activeCase(c, ctx = {}, md = readUpgradeTodo()) {
  const p = PROPOSED_CASES[/** @type {keyof typeof PROPOSED_CASES} */ (c.id)];
  if (!p || !useProposed(p.def, ctx, md)) return c;
  const nc = p.make();
  return { ...c, ...nc, check: nc.check.bind(nc) };
}
