/**
 * Packed Gaussians of the Orbitals_Mode lobe parts (canvas-first-ui task
 * 23.1, Req 31.1, 31.2; design §24), pure: the storage-buffer form the
 * WebGPU lobe fragment loops over, `LOBE_GAUSS_FLOATS` per Gaussian (two
 * vec4f): centre x, y (px), amplitude (the part's normalised column n at
 * the centre), 0, then Σ'⁻¹ xx, xy, yy (px⁻²), 0. A part's record holds the
 * offset and count of its run (splatLobes.js). `packSet` writes a part's
 * scratch set (splatLobeGauss.js) and its quad bound; `lobeColumn` is the
 * CPU reference of the fragment loop: n and its analytic gradient.
 * @module sim/splat/splatLobePack
 */
import { SET_FLOATS as F } from '#sim/splat/splatLobeGauss.js';

/** Floats per packed Gaussian (two vec4f). */
export const LOBE_GAUSS_FLOATS = 8;
/**
 * n a part's quad bound may leave out at its edge, a bound on the sum over its Gaussians: below
 * the fill's lowest level (`glowIso` − `soft`, 0.14), so the quad clips nothing drawn.
 */
export const EDGE_N = 0.1;

/** `a`, or a copy grown to at least `n` (doubling), for the reused record buffers. @param {Float32Array} a @param {number} n */
export const growF32 = (a, n) => {
  if (a.length >= n) return a;
  const g = new Float32Array(Math.max(n, 2 * a.length));
  g.set(a);
  return g;
};

/**
 * Pack set `s` × `scale` (column → n) at Gaussian `at` of `out`, and its quad bound into `q` at
 * `qo`: centre x, y and half-axes a (x, y), b (x, y), oriented on the unit axis (ux, uy) about
 * (cx, cy) and wide enough that the n it leaves out is ≤ EDGE_N, plus 1 px.
 * @param {import('#sim/splat/splatLobeGauss.js').GaussSet} s @param {number} scale
 * @param {Float32Array} out @param {number} at
 * @param {number} ux @param {number} uy @param {number} cx @param {number} cy
 * @param {Float32Array} q @param {number} qo
 */
export function packSet(s, scale, out, at, ux, uy, cx, cy, q, qo) {
  const g = s.g;
  let u0 = 0,
    u1 = 0,
    v0 = 0,
    v1 = 0;
  for (let i = 0, o = 0; i < s.n; i++, o += F) {
    const xx = g[o + 2],
      xy = g[o + 3],
      yy = g[o + 4];
    const amp = g[o + 5] * scale;
    const p = (at + i) * LOBE_GAUSS_FLOATS;
    out[p] = g[o];
    out[p + 1] = g[o + 1];
    out[p + 2] = amp;
    out[p + 3] = 0;
    out[p + 4] = g[o + 8];
    out[p + 5] = g[o + 9];
    out[p + 6] = g[o + 10];
    out[p + 7] = 0;
    const k = Math.abs(amp) * s.n;
    if (!(k > EDGE_N)) continue;
    const r = Math.sqrt(2 * Math.log(k / EDGE_N));
    const dx = g[o] - cx,
      dy = g[o + 1] - cy;
    const pu = dx * ux + dy * uy,
      pv = -dx * uy + dy * ux;
    const su = r * Math.sqrt(xx * ux * ux + 2 * xy * ux * uy + yy * uy * uy);
    const sv = r * Math.sqrt(xx * uy * uy - 2 * xy * ux * uy + yy * ux * ux);
    u0 = Math.min(u0, pu - su);
    u1 = Math.max(u1, pu + su);
    v0 = Math.min(v0, pv - sv);
    v1 = Math.max(v1, pv + sv);
  }
  const mu = (u0 + u1) / 2,
    mv = (v0 + v1) / 2,
    hu = (u1 - u0) / 2 + 1,
    hv = (v1 - v0) / 2 + 1;
  q[qo] = cx + mu * ux - mv * uy;
  q[qo + 1] = cy + mu * uy + mv * ux;
  q[qo + 2] = hu * ux;
  q[qo + 3] = hu * uy;
  q[qo + 4] = -hv * uy;
  q[qo + 5] = hv * ux;
}

/**
 * The CPU reference of the lobe fragment: normalised column n (≥ 0) and its gradient (per px)
 * at screen (x, y) of `cnt` packed Gaussians from Gaussian `off` of `gauss`.
 * @param {Float32Array} gauss @param {number} off @param {number} cnt @param {number} x
 * @param {number} y @param {{ n: number, gx: number, gy: number }} [out]
 */
export function lobeColumn(gauss, off, cnt, x, y, out = { n: 0, gx: 0, gy: 0 }) {
  let n = 0,
    gx = 0,
    gy = 0;
  for (let i = off; i < off + cnt; i++) {
    const o = i * LOBE_GAUSS_FLOATS;
    const dx = x - gauss[o],
      dy = y - gauss[o + 1];
    const sx = gauss[o + 4] * dx + gauss[o + 5] * dy,
      sy = gauss[o + 5] * dx + gauss[o + 6] * dy;
    const e = gauss[o + 2] * Math.exp(-0.5 * (dx * sx + dy * sy));
    n += e;
    gx -= e * sx;
    gy -= e * sy;
  }
  out.n = Math.max(0, n);
  out.gx = gx;
  out.gy = gy;
  return out;
}
