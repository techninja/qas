/**
 * Lobe silhouettes of the Canvas fallback (canvas-first-ui task 23.1, Req
 * 31.2, 31.5; design §24), pure and cached: the CPU reference contour of a
 * lobe's projected column density at an iso level, from its full fitted
 * mixture.
 *
 * A shape is one lobe of one cached mixture (`shapeIndex`): its Gaussians
 * turned so the lobe's axis (its + phase's centroid direction) is +z. The
 * Canvas fallback cannot sum a mixture per pixel, so the silhouette is
 * precomputed at TILT_STEPS + 1 tilts of the axis from the view axis (end on
 * to side on, about y): projected orthographically, normalised by the +
 * phase's peak, and the level's first crossing found on CONTOUR_RAYS rays
 * from the phase's own peak, in pm about the nucleus with the axis on +x.
 * The draw turns, scales and interpolates it (`contourAt`). A lobe seen
 * from behind projects the same column, so 0–90° is enough; radial shells
 * are circles; a lobe with no axis (Fe's d) has none (−1).
 * @module sim/splat/splatLobeContour
 */
import { GAUSS_STRIDE, axisRotation, transformMixture } from '#sim/splat/orbitalMixture.js';
import { atomFrame, frameMatrix } from '#sim/splat/splatFrame.js';
import { keyIndex } from '#sim/splat/splatLobeMerge.js';
import { newSet, pushSet, setAt, setMoments, setPeak } from '#sim/splat/splatLobeGauss.js';

/** Rays per contour; tilt intervals from end on to side on. */
export const CONTOUR_RAYS = 40;
export const TILT_STEPS = 9;
const H = 6;

/**
 * @typedef {{ g: number[], axis: number[], rms: number, radial: boolean,
 *   cache: Map<string, Float32Array | null> }} Shape  canonical mixture (lobe on +z, pm), the
 *   lobe's axis in its mixture's frame, the + phase's RMS radius (pm), and the contours
 */
/** @type {Shape[]} */
const SHAPES = [];
/** @type {WeakMap<object, Map<string, number>>} */
const byMix = new WeakMap();

/** The shape of index `i`. @param {number} i */
export const shapeAt = (i) => SHAPES[i];

/**
 * Index of the shape of lobe `key` of mixture `mix` (registered on first use), or −1.
 * @param {import('#sim/splat/splatCompact.js').AtomMixture} mix @param {string} key
 */
export function shapeIndex(mix, key) {
  let m = byMix.get(mix);
  if (!m) byMix.set(mix, (m = new Map()));
  const known = m.get(key);
  if (known !== undefined) return known;
  const set = keyIndex(mix).get(key);
  const at = set ? [...set.phases[0], ...set.phases[1]] : [];
  const flat = at.flatMap((i) => [...mix.g.subarray(i * GAUSS_STRIDE, (i + 1) * GAUSS_STRIDE)]);
  const [c, M] = [
    [0, 0, 0],
    [1, 2, 3, 4, 7, 9],
  ];
  let [W, r2] = [0, 0];
  for (let o = 0; o < flat.length; o += GAUSS_STRIDE) {
    if (flat[o + 10] < 0 || !(flat[o] > 0)) continue;
    W += flat[o];
    for (let d = 0; d < 3; d++) c[d] += flat[o] * flat[o + 1 + d];
    for (const d of M) r2 += flat[o] * (d < 4 ? flat[o + d] ** 2 : flat[o + d]); // |μ|² + tr Σ
  }
  const rms = W > 0 ? Math.sqrt(r2 / W) : 0;
  const len = W > 0 ? Math.hypot(...c) / W : 0;
  let idx = -1;
  if (set && rms > 0 && (set.radial || len > 0.05 * rms)) {
    const axis = set.radial ? [0, 0, 1] : c.map((v) => v / (W * len));
    const R = frameMatrix(atomFrame(/** @type {[number, number, number]} */ (axis)));
    const Rt = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
    const g = set.radial ? flat : transformMixture(flat, Rt);
    idx = SHAPES.push({ g, axis, rms, radial: set.radial, cache: new Map() }) - 1;
  }
  m.set(key, idx);
  return idx;
}

/**
 * Contour (pm about the nucleus, CONTOUR_RAYS points x, y, the axis along +x) of phase `ph`
 * (0 +, 1 −) of shape `i` at tilt step `ti` and level `level` of its + peak; null when the
 * phase does not reach the level.
 * @param {number} i @param {number} ph @param {number} ti @param {number} level
 * @returns {Float32Array | null}
 */
export function contour(i, ph, ti, level) {
  const s = SHAPES[i];
  const t = s.radial ? 0 : ti;
  const k = `${ph}|${t}|${level}`;
  if (s.cache.has(k)) return /** @type {Float32Array | null} */ (s.cache.get(k));
  const g = transformMixture(s.g, axisRotation('y', (90 * t) / TILT_STEPS));
  const sets = [newSet(), newSet()];
  for (let o = 0; o < g.length; o += GAUSS_STRIDE) {
    const [xx, xy, yy] = [g[o + 4], g[o + 5], g[o + 7]];
    const A = g[o] / (2 * Math.PI * Math.sqrt(xx * yy - xy * xy));
    pushSet(sets[g[o + 10] < 0 ? 1 : 0], g[o + 1], g[o + 2], xx, xy, yy, A, g[o], g[o + 3]);
  }
  const m = { W: 0, sx: 0, sy: 0, z: 0, xx: 0, xy: 0, yy: 0 };
  const peakOf = (/** @type {number} */ p, /** @type {{ x: number, y: number }} */ at) => {
    setMoments(sets[p], m);
    return m.W > 0 ? setPeak(sets[p], m.sx, m.sy, at) : 0;
  };
  const at = { x: 0, y: 0 };
  const top = peakOf(0, at);
  const own = ph ? peakOf(1, at) : top;
  /** @type {Float32Array | null} */
  let out = null;
  if (top > 0 && own >= level * top) {
    const L = level * top;
    const step = s.rms / 24;
    out = new Float32Array(2 * CONTOUR_RAYS);
    for (let r = 0; r < CONTOUR_RAYS; r++) {
      const [ux, uy] = [
        Math.cos((2 * Math.PI * r) / CONTOUR_RAYS),
        Math.sin((2 * Math.PI * r) / CONTOUR_RAYS),
      ];
      const f = (/** @type {number} */ d) => setAt(sets[ph], at.x + d * ux, at.y + d * uy);
      let d = 0;
      while (d < 8 * s.rms && f(d + step) >= L) d += step;
      let [lo, hi] = [d, d + step];
      for (let b = 0; b < H; b++) {
        const mid = (lo + hi) / 2;
        if (f(mid) >= L) lo = mid;
        else hi = mid;
      }
      out[2 * r] = at.x + lo * ux;
      out[2 * r + 1] = at.y + lo * uy;
    }
  }
  s.cache.set(k, out);
  return out;
}

/**
 * Contour of phase `ph` of shape `i` at `tilt` (rad, 0 end on … π/2 side on) and `level`, the
 * two nearest tilt steps interpolated, into `out`; false when there is none.
 * @param {number} i @param {number} ph @param {number} tilt @param {number} level
 * @param {Float32Array} out  2·CONTOUR_RAYS
 */
export function contourAt(i, ph, tilt, level, out) {
  const f = Math.min(1, Math.max(0, tilt / (Math.PI / 2))) * TILT_STEPS;
  const i0 = Math.floor(f),
    i1 = Math.min(TILT_STEPS, i0 + 1),
    t = f - i0;
  const a = contour(i, ph, i0, level);
  const b = SHAPES[i].radial || i1 === i0 ? a : contour(i, ph, i1, level);
  if (a && b) for (let k = 0; k < out.length; k++) out[k] = a[k] + (b[k] - a[k]) * t;
  else if (a || b) out.set(/** @type {Float32Array} */ (t < 0.5 ? (a ?? b) : (b ?? a)));
  return Boolean(a || b);
}
