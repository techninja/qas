/**
 * Canvas_LOD of the orbital clouds layer (canvas-first-ui task 31.3, Req 41.4–41.7; design §34;
 * split from sandboxOrbitals.js). Above `CANVAS_SPLAT_MAX_ATOMS` atoms without usable WebGPU,
 * while the Canvas_LOD budget holds (splatLodBudget.js), the splat Canvas fallback draws the
 * clouds of the cloud set (splatLod.js `nearestForClouds`, handed to it as `view.only`) and the
 * Canvas_Renderer the plain glow for the rest (`setSplatClouds(true, set)`, splatChoice.js).
 *
 * The set is the `max` atoms nearest the Selection, then the Camera focus of the last frame's
 * view (`lastView`). It is chosen again at most every LOD_REFRESH_MS, and at once when the
 * Selection changes, with the incumbents' hysteresis (`LOD_SLACK`), so it follows the focus
 * and the Selection without flicker at the cut. Each Canvas_LOD frame's interval is noted into
 * the budget of its Cloud_Mode and Req 18 scene class (the cost differs by mode, the target by
 * class); once that budget latches over, `onOver` runs (the console note, Req 41.6) and the
 * plain glow stays for that mode and class until the page reloads, so a later scene load does
 * not draw clouds for a second before it falls back again. Another mode is measured afresh.
 * @module pages/sandbox/sandboxOrbitalsLod
 */
import SimState from '#store/SimState.js';
import { lastView } from '#sim/renderPick.js';
import { cloudModeOf } from '#sim/splat/splatCloudMode.js';
import { lodAtoms, lodFocus, nearestForClouds } from '#sim/splat/splatLod.js';
import { LOD_BUDGET, lodBudget } from '#sim/splat/splatLodBudget.js';

/** The longest the cloud set is kept before it is chosen again, ms. */
export const LOD_REFRESH_MS = 250;

/**
 * @typedef {object} CanvasLodOptions
 * @property {() => string | undefined} [mode]  the Cloud_Mode (default `SimState.view.cloudMode`)
 * @property {() => any} [view]  the last frame's view (default `lastView`)
 * @property {() => number} [now]  the clock, ms (default `performance.now`)
 * @property {import('#sim/splat/splatLodBudget.js').LodBudgetConfig} [budget]  default LOD_BUDGET
 * @property {() => void} [onOver]  runs once each time a budget latches over
 */
/**
 * The Canvas_LOD part of the orbital layer's `state()`: whether it draws this frame, the
 * cloud set's size, the last checked frame rate (NaN before), and why its budget is over.
 * @typedef {{ lod: boolean, clouds: number, lodFps: number, lodOver: string }} LodState
 */

/** The Selection's atom ids: the molecule's and the marked or single atom. */
function selectionIds() {
  const ids = [...(SimState.selectedMoleculeIds ?? [])];
  const id = SimState.selectedAtomId;
  return id === null || id === undefined ? ids : [...ids, id];
}

/** @param {CanvasLodOptions} [o] */
export function createCanvasLod(o = {}) {
  const { view = lastView, now = () => performance.now() } = o;
  const mode = o.mode ?? (() => /** @type {any} */ (SimState.view)?.cloudMode);
  const cfg = o.budget ?? LOD_BUDGET;
  /** @type {Map<string, ReturnType<typeof lodBudget>>} by Cloud_Mode and scene class */
  const budgets = new Map();
  let budget = lodBudget(cfg);
  /** @type {Set<number> | null} */ let set = null;
  /** @type {unknown[]} */ let key = [];
  let [at, last, on] = [-Infinity, NaN, false];
  /** The cloud set of this frame's world atoms. @param {number} max */
  const choose = (max) => {
    const v = view();
    const box = [SimState.domainW || 0, SimState.domainH || 0, SimState.domainDepth || 0];
    const { focus, flat } = lodFocus(v, box);
    const atoms = lodAtoms(SimState.atoms, v, box);
    return new Set(nearestForClouds(atoms, focus, selectionIds(), max, { flat, keep: set }).cloud);
  };
  return {
    /** Whether the Canvas_LOD may draw: its budget holds, or is still being measured. */
    allowed() {
      const heavy = SimState.atoms.length > cfg.heavyAtoms ? 'heavy' : 'light';
      const k = `${cloudModeOf(mode())}|${heavy}`;
      if (!budgets.has(k)) budgets.set(k, lodBudget(cfg));
      budget = budgets.get(k) ?? budget;
      return budget.holds();
    },
    /**
     * This frame's cloud set while the Canvas_LOD draws (`lod`), else null.
     * @param {boolean} lod @param {number} max
     */
    pick(lod, max) {
      if (!lod) [on, set, last] = [false, null, NaN];
      if (!lod) return null;
      on = true;
      const t = now();
      const sel = SimState.selectedMoleculeIds;
      const k = [sel, sel?.size, SimState.selectedAtomId];
      if (!set || t - at >= LOD_REFRESH_MS || k.some((x, i) => x !== key[i])) {
        [set, at, key] = [choose(max), t, k];
      }
      return set;
    },
    /** The view the clouds draw under: on the Canvas_LOD path, the cloud set's atoms only. @param {any} v */
    view: (v) => (on && v ? { ...v, only: set } : v),
    /**
     * Run the cloud draw; on the Canvas_LOD path, note the frame's interval into the budget.
     * @template T @param {() => T} draw @returns {T}
     */
    time(draw) {
      if (!on) return draw();
      const t = now();
      if (budget.note(t - last, SimState.atoms.length)) o.onOver?.();
      last = t;
      return draw();
    },
    /** @returns {LodState} */
    state() {
      const { fps, over } = budget.get();
      return { lod: on, clouds: on && set ? set.size : 0, lodFps: fps, lodOver: over };
    },
  };
}
