/**
 * Seed sweep (Req 19.11): scenes, seed tokens and Matrix_Blocks (split from
 * realism.js).
 * @module scripts/validate/tests/realismSeeds
 */
import { block } from '../matrixTests.js';
import { argvToBlock } from '../fold.js';
import { CASES } from './baseline.js';
import { EXPERIMENTS } from './experiments.js';

/** `grid_fill` scenes of the seed sweep (Req 19.11). */
export const SEED_SCENES = Object.freeze(['knallgas', 'h2_f2', 'methane_burn']);
/** Default seeds: the catalog seed and 5 more. */
export const DEFAULT_SEEDS = Object.freeze(['+0', '+1', '+2', '+3', '+4', '+5']);
/** Default spark frame of the sparked seed-sweep scenes (`scenes.rs` `Ignition::Spark{frame}`). */
export const SPARK_FRAMES = Object.freeze({ knallgas: 10, h2_f2: 40, methane_burn: 10 });
/** Single-run Baseline_Tests on a seed-sweep scene (T3 `--pair-profile` runs no scene). */
export const SEED_BASELINES = CASES.filter(
  (c) =>
    !c.direct &&
    !Array.isArray(c.args[0]) &&
    SEED_SCENES.includes(/** @type {string} */ (c.args[0])),
);
/** Target_Tests (and gates) of `experiments.js` on a seed-sweep scene. */
export const SEED_EXPERIMENTS = EXPERIMENTS.filter((e) =>
  SEED_SCENES.includes(String(e.axes.scene)),
);
/**
 * Seed axis values from `--seeds` (or the default +0..+5). Values are listed
 * one by one, not as a range string, so the registry's cell count is exact.
 * @param {{ seeds?: import('../registry.js').Seeds | null }} [ctx]
 */
export const seedTokens = (ctx = {}) =>
  ctx.seeds ? ctx.seeds.values.map((v) => (ctx.seeds?.relative ? `+${v}` : v)) : [...DEFAULT_SEEDS];
/**
 * Matrix_Blocks of the seed sweep: one per test, block id = test id.
 * Baseline argvs go through `fold.argvToBlock` (`--spark` → `spark: D`,
 * `frames: N + D`); the `preset` axis comes from the registry's `--config`.
 * @param {{ seeds?: import('../registry.js').Seeds | null }} [ctx]
 */
export function seedBlocks(ctx = {}) {
  const seed = seedTokens(ctx);
  const sparkFrame = (/** @type {string} */ s) =>
    SPARK_FRAMES[/** @type {keyof SPARK_FRAMES} */ (s)];
  const base = SEED_BASELINES.map((c) => {
    const b = argvToBlock(c.id, /** @type {string[]} */ (c.args), { presets: ['_'], sparkFrame });
    const axes = { ...b.axes };
    delete axes.preset;
    return block(c.id, { ...axes, seed }, { output: b.output, detail: ['output'] });
  });
  const exp = SEED_EXPERIMENTS.map((e) => block(e.id, { ...e.axes, seed }, { detail: e.detail }));
  return [...base, ...exp];
}
