/**
 * The Canvas_LOD frame budget (canvas-first-ui task 31.3, Req 41.4, 41.5, 18.2, 18.3; design §34),
 * pure: a latch over the page's render frame rate while the Canvas_LOD draws (the splat Canvas
 * fallback drawing the cloud set, splatLod.js, and the Canvas_Renderer the glow for the rest).
 *
 * It measures the frame rate, not the draw's main-thread time, because on the Reference_Device
 * most of the Canvas fallback's cost is raster work after the draw calls return: knallgas_3d in
 * Combined_Mode spent 6.6 ms of script per frame yet ran at 37 fps; Density_Mode held 59 fps
 * (`.check/cfui-31.3/lodCost-3.out`). The target is the Req 18 render budget of the scene's
 * class: `fps` (Req 18.2, the ~200-atom reference scene) up to `heavyAtoms` atoms, else
 * `heavyFps` (Req 18.3, the ~400-atom scene), less the perf harness's `tolerance`.
 *
 * It holds while it is measuring, so the clouds draw and can be measured. The first `warmup`
 * frames are left out (the mixture and lobe-silhouette caches fill then). From then on the rate
 * of the last `window` frames, their slowest `trim` share left out (a GC pause, a cache fill),
 * is checked every `window / 2` frames, and once one is under the target the budget latches as
 * not holding: the page keeps the plain glow and the explanatory Cloud_Mode toggle (Req 41.5).
 * The latch is the hysteresis: the path never flaps between the clouds and the glow.
 * @module sim/splat/splatLodBudget
 */

/** The tunables, read live (a live check may change them; a test passes its own). */
export const LOD_BUDGET = {
  fps: 60,
  heavyFps: 30,
  heavyAtoms: 300,
  tolerance: 0.05,
  trim: 0.05,
  warmup: 10,
  window: 40,
};

/** @typedef {typeof LOD_BUDGET} LodBudgetConfig */

/**
 * The frame rate (fps) of frame intervals `dts` (ms), their slowest `trim` share left out.
 * @param {readonly number[]} dts @param {number} trim
 */
export function trimmedFps(dts, trim) {
  const s = [...dts].sort((a, b) => a - b);
  const kept = s.slice(0, Math.max(1, s.length - Math.floor(trim * s.length)));
  const mean = kept.reduce((t, x) => t + x, 0) / kept.length;
  return mean > 0 ? 1000 / mean : Infinity;
}

/**
 * The lowest frame rate the budget accepts for a scene of `atoms` atoms.
 * @param {number} atoms @param {LodBudgetConfig} [cfg]
 */
export const floorFps = (atoms, cfg = LOD_BUDGET) =>
  (atoms > cfg.heavyAtoms ? cfg.heavyFps : cfg.fps) * (1 - cfg.tolerance);

/**
 * A Canvas_LOD budget latch.
 * @param {LodBudgetConfig} [cfg]  default `LOD_BUDGET`
 */
export function lodBudget(cfg = LOD_BUDGET) {
  /** @type {number[]} */
  const recent = [];
  let seen = 0;
  let fps = NaN;
  let over = '';
  return {
    /** Whether the Canvas_LOD may draw: within the budget, or still being measured. */
    holds: () => !over,
    /**
     * Note one Canvas_LOD frame: the interval since the last one (ms) and the atom count.
     * Returns true on the frame the budget latches over.
     * @param {number} dt @param {number} atoms
     */
    note(dt, atoms) {
      if (over || !(dt >= 0) || ++seen <= cfg.warmup) return false;
      const n = Math.max(1, Math.floor(cfg.window));
      recent.push(dt);
      if (recent.length > n) recent.shift();
      if (recent.length < n || (seen - cfg.warmup - n) % Math.max(1, n >> 1)) return false;
      fps = trimmedFps(recent, cfg.trim);
      const floor = floorFps(atoms, cfg);
      if (fps >= floor) return false;
      over = `${fps.toFixed(1)} fps < ${floor.toFixed(1)} fps over ${n} frames`;
      return true;
    },
    /** The last checked frame rate (fps, NaN before the first check) and why it is over. */
    get: () => ({ fps, over }),
  };
}
