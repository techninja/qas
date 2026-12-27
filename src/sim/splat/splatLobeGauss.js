/**
 * A lobe part's projected Gaussians (canvas-first-ui task 23.1, Req 31.1,
 * 31.2; design §24), pure, allocation-free in its loops: a part's growable
 * scratch set (its Gaussians projected by Σ' = J·Σ·Jᵀ with the task 21.2
 * column peak A), its column at a point, its 2D moments, and its peak by
 * mean shift. The packed form the WebGPU fragment reads: splatLobePack.js.
 * @module sim/splat/splatLobeGauss
 */

/** Floats per Gaussian: cx, cy, Σ' xx, xy, yy (px), A, electrons W, depth z (pm), Σ'⁻¹ xx, xy, yy. */
export const SET_FLOATS = 11;
const ITERS = 10;
const F = SET_FLOATS;

/** @typedef {{ g: Float64Array, n: number }} GaussSet */
/** A growable scratch set. @returns {GaussSet} */
export const newSet = () => ({ g: new Float64Array(32 * F), n: 0 });

/**
 * Append a projected Gaussian to `s`.
 * @param {GaussSet} s @param {number} sx @param {number} sy @param {number} xx @param {number} xy
 * @param {number} yy @param {number} A @param {number} W @param {number} z
 */
export function pushSet(s, sx, sy, xx, xy, yy, A, W, z) {
  if (s.g.length < (s.n + 1) * F) {
    const grown = new Float64Array(2 * s.g.length);
    grown.set(s.g);
    s.g = grown;
  }
  const g = s.g,
    o = s.n++ * F;
  const det = xx * yy - xy * xy;
  g[o] = sx;
  g[o + 1] = sy;
  g[o + 2] = xx;
  g[o + 3] = xy;
  g[o + 4] = yy;
  g[o + 5] = A;
  g[o + 6] = W;
  g[o + 7] = z;
  g[o + 8] = yy / det;
  g[o + 9] = -xy / det;
  g[o + 10] = xx / det;
}

/** Column of set `s` at (x, y). @param {GaussSet} s @param {number} x @param {number} y */
export function setAt(s, x, y) {
  const g = s.g;
  let t = 0;
  for (let o = 0; o < s.n * F; o += F) {
    const dx = x - g[o],
      dy = y - g[o + 1];
    t +=
      g[o + 5] *
      Math.exp(-0.5 * (g[o + 8] * dx * dx + 2 * g[o + 9] * dx * dy + g[o + 10] * dy * dy));
  }
  return t;
}

/**
 * @typedef {{ W: number, sx: number, sy: number, z: number, xx: number, xy: number, yy: number }}
 *   Moments  electrons, centre (px), depth (pm) and 2D covariance (px²) of the positive Gaussians
 */
/** Moments of set `s` into `m`. @param {GaussSet} s @param {Moments} m */
export function setMoments(s, m) {
  const g = s.g;
  let W = 0,
    x = 0,
    y = 0,
    z = 0,
    xx = 0,
    xy = 0,
    yy = 0;
  for (let o = 0; o < s.n * F; o += F) {
    const w = g[o + 6];
    if (!(w > 0)) continue;
    W += w;
    x += w * g[o];
    y += w * g[o + 1];
    z += w * g[o + 7];
    xx += w * (g[o + 2] + g[o] * g[o]);
    xy += w * (g[o + 3] + g[o] * g[o + 1]);
    yy += w * (g[o + 4] + g[o + 1] * g[o + 1]);
  }
  m.W = W;
  if (!(W > 0)) return m;
  m.sx = x / W;
  m.sy = y / W;
  m.z = z / W;
  m.xx = Math.max(xx / W - m.sx * m.sx, 1e-6);
  m.xy = xy / W - m.sx * m.sy;
  m.yy = Math.max(yy / W - m.sy * m.sy, 1e-6);
  return m;
}

/**
 * Peak column of set `s` by mean shift (x ← (Σ aᵢSᵢ)⁻¹ Σ aᵢSᵢμᵢ, aᵢ = Aᵢ e^(−½dᵀSᵢd), Sᵢ =
 * Σ'ᵢ⁻¹; each step's sums give the column at the point it leaves), from the better of
 * (x0, y0) (its moment centre) and its largest Gaussian's centre, until a step moves less than
 * 0.05 px or goes downhill; the peak's location goes to `at` when given.
 * @param {GaussSet} s @param {number} x0 @param {number} y0
 * @param {{ x: number, y: number } | null} [at]
 */
export function setPeak(s, x0, y0, at = null) {
  if (!s.n) return 0;
  const g = s.g,
    end = s.n * F;
  let top = 0;
  for (let o = F; o < end; o += F) if (g[o + 5] > g[top + 5]) top = o;
  let x = g[top],
    y = g[top + 1];
  if (setAt(s, x0, y0) > setAt(s, x, y)) [x, y] = [x0, y0];
  let best = -Infinity,
    bx = x,
    by = y;
  for (let it = 0; it <= ITERS; it++) {
    let f = 0,
      a = 0,
      b = 0,
      d = 0,
      u = 0,
      v = 0;
    for (let o = 0; o < end; o += F) {
      const ia = g[o + 8],
        ib = g[o + 9],
        id = g[o + 10];
      const dx = x - g[o],
        dy = y - g[o + 1];
      const e = g[o + 5] * Math.exp(-0.5 * (ia * dx * dx + 2 * ib * dx * dy + id * dy * dy));
      f += e;
      a += e * ia;
      b += e * ib;
      d += e * id;
      u += e * (ia * g[o] + ib * g[o + 1]);
      v += e * (ib * g[o] + id * g[o + 1]);
    }
    if (!(f > best)) break;
    [best, bx, by] = [f, x, y];
    const det = a * d - b * b;
    if (!(det > 0) || !(a > 0)) break;
    const nx = (d * u - b * v) / det,
      ny = (a * v - b * u) / det;
    const moved = Math.hypot(nx - x, ny - y);
    [x, y] = [nx, ny];
    if (moved < 0.05) break;
  }
  if (at) [at.x, at.y] = [bx, by];
  return best;
}
