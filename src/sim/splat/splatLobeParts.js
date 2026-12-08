/**
 * Per-lobe helpers of the Orbitals_Mode lobe records (split from
 * splatLobes.js; canvas-first-ui tasks 21.5 and 23.1, design §23, §24),
 * pure: a lobe part's projected Gaussians, which of a lobe's two parts its
 * other phase hides seen end on, and the Canvas fallback's silhouette
 * fields of a lobe (its shape, screen angle, tilt and scale;
 * splatLobeContour.js).
 * @module sim/splat/splatLobeParts
 */
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';
import { toWorld } from '#sim/splat/splatFrame.js';
import { shapeAt, shapeIndex } from '#sim/splat/splatLobeContour.js';
import { pushSet } from '#sim/splat/splatLobeGauss.js';
import { W_MIN } from '#sim/splat/splatLobeMerge.js';
import { columnPeak, jacobianAt, projectCov } from '#sim/splat/splatProject.js';

/** @typedef {import('#sim/splat/splatLobeGauss.js').Moments} Moments */
/** @typedef {import('#sim/splat/splatLobeMerge.js').LobeItem} LobeItem */

const T = {
  m: [0, 0, 0],
  c: [0, 0, 0, 0, 0, 0],
  j: { sx: 0, sy: 0, k: 0, tx: 0, ty: 0 },
  p: { sx: 0, sy: 0, k: 0, xx: 0, xy: 0, yy: 0 },
};

/**
 * Phase `ph` (0 +, 1 −) of a lobe's items at nucleus `P` into the scratch set `s`: each fitted
 * Gaussian turned by its item's rotation, projected at its own mean (Σ' = J·Σ·Jᵀ + the slab
 * blur of `blurPm` pm + `minVarPx` px²), with its column peak, electrons and depth.
 * @param {LobeItem[]} items @param {number} ph @param {number[]} P
 * @param {import('#sim/renderTransform.js').ViewTransform} xf @param {number} blurPm
 * @param {number} minVarPx @param {import('#sim/splat/splatLobeGauss.js').GaussSet} s
 */
export function projectPhase(items, ph, P, xf, blurPm, minVarPx, s) {
  const { m, c, j, p } = T;
  s.n = 0;
  for (const { mix, w, R, set } of items)
    for (const i of set.phases[ph]) {
      const o = i * GAUSS_STRIDE,
        W = mix.g[o] * w;
      if (Math.abs(W) < W_MIN) continue;
      toWorld(R, mix.g, o, P, m, c);
      projectCov(c, jacobianAt(xf, m[0], m[1], m[2], j), (j.k * blurPm) ** 2 + minVarPx, p);
      pushSet(s, p.sx, p.sy, p.xx, p.xy, p.yy, columnPeak(W, p), W, m[2]);
    }
  return s;
}

/**
 * Whether the quad at `q[o…o + 5]` (centre, half-axes a, b; px) lies wholly off the canvas.
 * @param {Float32Array} q @param {number} o @param {{ w: number, h: number }} xf  the canvas size
 */
export function offScreen(q, o, xf) {
  const r = Math.hypot(q[o + 2], q[o + 3]) + Math.hypot(q[o + 4], q[o + 5]);
  return q[o] < -r || q[o] > xf.w + r || q[o + 1] < -r || q[o + 1] > xf.h + r;
}

/**
 * The phase (0 +, 1 −) of a lobe's two parts that the other hides, seen end
 * on: its centre within 1 σ of the front part's (a p orbital along the view
 * axis); −1 when neither is. The hidden part is not drawn, so the per-pixel
 * max does not mix the two phase colours there.
 * @param {Moments[]} ps  the parts' moments (z toward the viewer)
 */
export function occluded(ps) {
  const [front, back] = ps[0].z >= ps[1].z ? [0, 1] : [1, 0];
  const f = ps[front];
  const dx = ps[back].sx - f.sx,
    dy = ps[back].sy - f.sy;
  const det = f.xx * f.yy - f.xy * f.xy;
  const d2 = (f.yy * dx * dx - 2 * f.xy * dx * dy + f.xx * dy * dy) / Math.max(1e-12, det);
  return d2 < 1 ? back : -1;
}

/**
 * Silhouette fields of a lobe into `out`: 0 the shape of its largest item (−1: none, the lobe
 * draws its moment ellipse), 1–2 cos and sin of its axis's screen angle, 3 its tilt from the
 * view axis (rad), 4 px per shape pm: `k` (px per pm at the nucleus) × the items' weighted RMS
 * radius over the shape's (both charge states drawn at one size).
 * @param {LobeItem[]} items @param {number} k @param {Float32Array} out
 */
export function lobeShape(items, k, out) {
  let best = -1,
    R = /** @type {number[] | null} */ (null),
    top = -1,
    W = 0,
    rw = 0;
  for (const it of items) {
    const i = shapeIndex(it.mix, it.set.key);
    if (i < 0) continue;
    W += it.w;
    rw += it.w * shapeAt(i).rms;
    if (it.w > top) [top, best, R] = [it.w, i, it.R];
  }
  out.fill(0);
  out[0] = best;
  if (best < 0 || !R || !(W > 0)) return out;
  const S = shapeAt(best),
    a = S.axis;
  const wx = R[0] * a[0] + R[1] * a[1] + R[2] * a[2],
    wy = R[3] * a[0] + R[4] * a[1] + R[5] * a[2],
    wz = R[6] * a[0] + R[7] * a[1] + R[8] * a[2];
  const h = Math.hypot(wx, wy);
  out[1] = h > 1e-6 ? wx / h : 1;
  out[2] = h > 1e-6 ? wy / h : 0;
  out[3] = Math.atan2(h, Math.abs(wz));
  out[4] = (k * rw) / (W * S.rms);
  return out;
}
