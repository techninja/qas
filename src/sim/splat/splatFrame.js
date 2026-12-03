/**
 * Instance frames and the per-instance record of the Splat_Renderer (pure).
 *
 * The view has no Camera rotation (renderTransform.js), so a world offset
 * (pm) is a screen offset of offset·k px, k the px per pm at the atom's
 * depth. A frame M = [e1 e2 e3] (pm per template unit) turns a template
 * point p into the world offset M·p; the vertex shader and the Canvas
 * fallback both apply it.
 *
 * Instance record (INST_FLOATS float32):
 *   0 sx, 1 sy (px), 2 k (px/pm), 3 template slot,
 *   4–6 e1, 7 splat sigma (pm), 8–10 e2, 11 weight,
 *   12–14 e3, 15 slab blur (0–1), 16–18 colour (0–1), 19 point fraction.
 * @module sim/splat/splatFrame
 */

export const INST_FLOATS = 20;
/** Widest slab blur: the splat sigma grows by 1 + BLUR_GAIN at blur 1. */
export const BLUR_GAIN = 1.5;
/**
 * Cloud radius, px, at which the level of detail draws every template
 * point; below it the points drawn fall with the cloud's area on screen.
 */
export const LOD_PX = 48;
/** Fewest points drawn, as a fraction of the template. */
export const FRAC_MIN = 1 / 16;

/** @typedef {[number, number, number]} Vec3 */
/** @typedef {[Vec3, Vec3, Vec3]} Frame */

/** @type {Frame} */
export const IDENTITY = Object.freeze([
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]);

/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** @param {Vec3} v @param {number} s @returns {Vec3} */
const scale = (v, s) => [v[0] * s, v[1] * s, v[2] * s];
/** @param {Vec3} v @returns {Vec3 | null} */
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? scale(v, 1 / l) : null;
};

/** A unit vector ⟂ `e3`, in the screen plane when e3 is not along the view axis. @param {Vec3} e3 */
const perpendicular = (e3) => unit([-e3[1], e3[0], 0]) ?? [1, 0, 0];

/**
 * Orthonormal frame with z on `first` (the first bond) and x toward the
 * part of `second` (the second bond, if any) ⟂ to it; identity if `first`
 * is null or zero.
 * @param {Vec3 | null} first @param {Vec3 | null} [second]
 * @returns {Frame}
 */
export function atomFrame(first, second = null) {
  const e3 = first && unit(first);
  if (!e3) return IDENTITY;
  const along = second ? second[0] * e3[0] + second[1] * e3[1] + second[2] * e3[2] : 0;
  const e1 =
    (second && unit(/** @type {Vec3} */ (second.map((c, i) => c - along * e3[i])))) ??
    perpendicular(e3);
  return [e1, cross(e3, e1), e3];
}

/**
 * Bond frame: z along `d` (A → B, pm) stretched by |d| / `length`, the
 * template's bond length, so the shared density follows the bond as it vibrates.
 * @param {Vec3} d @param {number} length @returns {Frame | null}
 */
export function bondFrame(d, length) {
  const e3 = unit(d);
  if (!e3) return null;
  const e1 = perpendicular(e3);
  return [e1, cross(e3, e1), scale(e3, Math.hypot(d[0], d[1], d[2]) / length)];
}

/**
 * Fraction of a template's points drawn: fewer for small (on-screen radius
 * `rPx`), faint (`weight`) or blurred instances.
 * @param {number} rPx @param {number} weight @param {number} blur
 */
export function lodFraction(rPx, weight, blur) {
  const size = Math.min(1, (rPx / LOD_PX) ** 2);
  return Math.max(FRAC_MIN, Math.min(1, (size * Math.min(1, 0.3 + weight)) / (1 + 2 * blur)));
}

/**
 * Write instance `i` into `out`.
 * @param {Float32Array} out @param {number} i
 * @param {{ sx: number, sy: number, k: number, slot: number, frame: Frame, sigma: number,
 *   weight: number, blur: number, rgb: number[], frac: number }} r
 */
export function writeInstance(out, i, r) {
  const o = i * INST_FLOATS;
  const [e1, e2, e3] = r.frame;
  out.set([r.sx, r.sy, r.k, r.slot, ...e1, r.sigma, ...e2, r.weight, ...e3, r.blur], o);
  out.set([r.rgb[0] / 255, r.rgb[1] / 255, r.rgb[2] / 255, r.frac], o + 16);
}
