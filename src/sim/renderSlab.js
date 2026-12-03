/**
 * Focal_Slab of the 3D view (canvas-first-ui Req 20.1–20.3, 20.5), pure:
 * the in-slab test and the blur/dim factor of an atom by its depth distance
 * from the focal plane, shared by `buildView` (renderView.js), picking
 * (renderPick.js) and any other renderer (the WebGPU splats).
 *
 * The slab is `SimState.view.slabDepth` (the focal plane z, pm, in the box
 * frame z ∈ [−D/2, D/2], 0 = the midplane) and `slabThickness` (pm, the full
 * thickness). In the 3D perspective view an atom is in the slab when its drawn
 * depth is within half the thickness of the focal plane; outside, it is drawn
 * blurred and dimmed by how far outside it is, and it cannot be picked.
 *
 * The 2D orthographic view is the thin slab at the midplane viewed straight
 * on: the projection draws every atom in that one plane, so every atom is in
 * the slab, sharp and pickable, and the 2D view is drawn exactly as before.
 * @module sim/renderSlab
 */

/** Thinnest slab, pm (about one atom core across). */
export const SLAB_MIN_PM = 50;
/** Slab thickness when none is set, pm: about one molecular layer. */
export const SLAB_DEFAULT_PM = 400;
/** Depth distance outside the slab, pm, over which the blur and dim reach 63 % of their range. */
export const SLAB_FALLOFF_PM = 300;
/** Dim (alpha removed) just outside the slab and far from it. */
export const DIM_EDGE = 0.35;
export const DIM_MAX = 0.85;
/** Blur (0–1, a fraction of the renderer's widest blur) just outside the slab. */
export const BLUR_EDGE = 0.25;

/**
 * @typedef {object} FocalSlab
 * @property {boolean} active  false in the 2D view (and for a box with no depth): all in-slab
 * @property {number} depth  focal plane z, pm
 * @property {number} thickness  pm
 * @property {number} half  thickness / 2, pm
 */
/** @typedef {{ inSlab: boolean, dim: number, blur: number }} SlabFactor */

/**
 * Focal depth `z` (pm) clamped to the box z range [−D/2, D/2]; not finite → the midplane.
 * @param {*} z @param {number} D  box depth, pm (Infinity: no bound)
 */
export function clampSlabDepth(z, D) {
  const h = D > 0 ? D / 2 : 0;
  return Number.isFinite(z) ? Math.min(h, Math.max(-h, z)) : 0;
}

/**
 * Slab thickness `t` (pm) clamped to [SLAB_MIN_PM, D]; not a finite positive number → SLAB_DEFAULT_PM.
 * @param {*} t @param {number} D  box depth, pm (Infinity: no bound)
 */
export function clampSlabThickness(t, D) {
  const hi = D > 0 ? Math.max(SLAB_MIN_PM, D) : SLAB_MIN_PM;
  const v = Number.isFinite(t) && t > 0 ? t : SLAB_DEFAULT_PM;
  return Math.min(hi, Math.max(SLAB_MIN_PM, v));
}

/**
 * The slab in effect for view settings `vs` in a box of depth `D` (pm): the
 * set slab clamped to the box in the 3D view, the thin midplane slab in 2D.
 * @param {{ mode?: string, slabDepth?: number, slabThickness?: number } | null | undefined} vs
 * @param {number} D
 * @returns {FocalSlab}
 */
export function focalSlab(vs, D) {
  if (vs?.mode !== 'persp' || !(D > 0)) return { active: false, depth: 0, thickness: 0, half: 0 };
  const thickness = clampSlabThickness(vs.slabThickness, D);
  return {
    active: true,
    depth: clampSlabDepth(vs.slabDepth ?? 0, D),
    thickness,
    half: thickness / 2,
  };
}

/** The factor of an in-slab atom: sharp and pickable. */
const SHARP = Object.freeze({ inSlab: true, dim: 0, blur: 0 });

/**
 * In-slab test and blur/dim factor of an atom at drawn depth `z` (pm, box
 * frame). In the slab: `{ inSlab: true, dim: 0, blur: 0 }`. Outside, with
 * u = 1 − exp(−(|z − depth| − half) / SLAB_FALLOFF_PM): dim = DIM_EDGE +
 * (DIM_MAX − DIM_EDGE)·u (the renderer multiplies the alpha by 1 − dim) and
 * blur = BLUR_EDGE + (1 − BLUR_EDGE)·u; both grow with the depth distance.
 * @param {number} z
 * @param {FocalSlab} slab  `focalSlab(…)`, or a built view's `view.slab`
 * @returns {SlabFactor}
 */
export function slabFactor(z, slab) {
  const out = Math.abs(z - slab.depth) - slab.half;
  if (!slab.active || !(out > 0)) return SHARP;
  const u = 1 - Math.exp(-out / SLAB_FALLOFF_PM);
  return {
    inSlab: false,
    dim: DIM_EDGE + (DIM_MAX - DIM_EDGE) * u,
    blur: BLUR_EDGE + (1 - BLUR_EDGE) * u,
  };
}
