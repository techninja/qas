/** Shared deterministic relax helpers for Phase B targets. */
import { run as defaultRun } from '../harness.js';
import { parseRelax } from '../parse.js';
import { withConfig } from './baseline.js';

/** Box edge of the molecule scenes (pm). */
export const MOL_BOX = 4000;
export const fmt = (/** @type {number | null | undefined} */ x) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'n/a' : (+x.toPrecision(4)).toString();
/**
 * Relax `scene` under `ctx.config` and parse the report.
 * @param {string} scene @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run]
 */
export async function relaxScene(scene, ctx = {}, run = defaultRun) {
  const { stdout } = await run(withConfig([scene, '--relax'], ctx.config));
  return parseRelax(stdout);
}
/** Model label of a relax report: `charge_model` plus the fallback detail. @param {import('../parse.js').Relax} r */
export const modelOf = (r) =>
  r.header.charge_model === 'qeq-fallback'
    ? `qeq-fallback (${r.chargeDetail})`
    : (r.header.charge_model ?? '?');
/** Minimum-image distance (pm) in the cubic molecule box. */
export const micDist = (
  /** @type {{x:number,y:number,z:number}} */ a,
  /** @type {{x:number,y:number,z:number}} */ b,
  L = MOL_BOX,
) => Math.hypot(...[a.x - b.x, a.y - b.y, a.z - b.z].map((d) => d - L * Math.round(d / L)));
