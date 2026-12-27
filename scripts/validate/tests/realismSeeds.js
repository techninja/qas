/**
 * Seed sweep (Req 19.11): scenes, seed tokens and Matrix_Blocks (split from
 * realism.js).
 * @module scripts/validate/tests/realismSeeds
 */
import { block } from '../matrixTests.js';
import { argvToBlock } from '../fold.js';
import { casesFor } from './baseline.js';
import { activeExperiments } from './experiments.js';
import { readUpgradeTodo } from '../thresholdApprovals.js';

/** `grid_fill` scenes of the seed sweep (Req 19.11). */
export const SEED_SCENES = Object.freeze(['knallgas', 'h2_f2', 'methane_burn']);
/** Default seeds: the catalog seed and 5 more. */
export const DEFAULT_SEEDS = Object.freeze(['+0', '+1', '+2', '+3', '+4', '+5']);
/** Default spark frame of the sparked seed-sweep scenes (`scenes.rs` `Ignition::Spark{frame}`). */
export const SPARK_FRAMES = Object.freeze({ knallgas: 10, h2_f2: 40, methane_burn: 10 });
/**
 * Single-run Baseline_Tests on a seed-sweep scene (T3 `--pair-profile` runs no
 * scene), under the definitions approved in `md` (`''`: all old). T5 and T9
 * leave the sweep once their multi-run definitions are approved.
 * @param {string} [md]
 */
export const seedBaselines = (md = readUpgradeTodo()) =>
  casesFor(md).filter(
    (c) =>
      !c.direct &&
      !Array.isArray(c.args[0]) &&
      SEED_SCENES.includes(/** @type {string} */ (c.args[0])),
  );
/**
 * Target_Tests (and gates) of `experiments.js` on a seed-sweep scene; T21
 * leaves once its retirement row is approved in `md`. @param {string} [md]
 */
export const seedExperiments = (md = readUpgradeTodo()) =>
  activeExperiments(md).filter((e) => SEED_SCENES.includes(String(e.axes.scene)));
/** The sweep under the repo's approvals. */
export const SEED_BASELINES = seedBaselines();
export const SEED_EXPERIMENTS = seedExperiments();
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
 * @param {{ seeds?: import('../registry.js').Seeds | null }} [ctx] @param {string} [md]
 */
export function seedBlocks(ctx = {}, md = readUpgradeTodo()) {
  const seed = seedTokens(ctx);
  const sparkFrame = (/** @type {string} */ s) =>
    SPARK_FRAMES[/** @type {keyof SPARK_FRAMES} */ (s)];
  const base = seedBaselines(md).map((c) => {
    const b = argvToBlock(c.id, /** @type {string[]} */ (c.args), { presets: ['_'], sparkFrame });
    const axes = { ...b.axes };
    delete axes.preset;
    return block(c.id, { ...axes, seed }, { output: b.output, detail: ['output'] });
  });
  const exp = seedExperiments(md).map((e) =>
    block(e.id, { ...e.axes, seed }, { detail: e.detail }),
  );
  return [...base, ...exp];
}
