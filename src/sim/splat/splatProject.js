/**
 * Anisotropic 3D Gaussian → exact 2D screen ellipse (pure): the 3D Gaussian
 * splatting projection Σ' = J·W·Σ·Wᵀ·Jᵀ (Zwicker et al., "EWA Splatting",
 * IEEE TVCG 8, 2002; Kerbl et al., "3D Gaussian Splatting", ACM TOG 42, 2023)
 * under the shared Camera transform (renderTransform.js `worldToScreen`).
 *
 * The view has no Camera rotation, so W is the identity (world x, y are
 * screen x, y and z is depth) and the map is
 *   u(p) = c + (p_xy − focus_xy − pan)·K·s(z),  K = ppm·zoom,  s = perspScale.
 * Its Jacobian at the Gaussian mean μ is J = K·s·[[1, 0, tx], [0, 1, ty]],
 * t = (μ_xy − focus_xy − pan)·s′/s with s′/s = s/camDist (0 where perspScale
 * is clamped near the camera). In the 2D orthographic view s = 1 and t = 0,
 * so J = K·[I₂ | 0] is constant.
 *
 * Column density: w·N(μ, Σ) integrated along the view ray is w·N₂(u(μ), Σ')
 * per px², and × (K·s)² per pm² at the Gaussian's depth, so the peak is
 *   A = w·(K·s)² / (2π·√det Σ')
 *     = ρ₀·(2π)^{3/2}·√det Σ / (2π·√det Σ'_pm),  ρ₀ = w / ((2π)^{3/2}·√det Σ)
 * the 3D peak and Σ'_pm = Σ' / (K·s)². Extra screen variance (the slab blur,
 * the anti-aliasing floor) is added to Σ' before A is taken, so it spreads
 * the column density without changing its integral.
 *
 * Instance record (INST_FLOATS float32), shared by both draw paths:
 *   0 sx, 1 sy (px), 2–3 axis a = σ₁·û₁ (px), 4–5 axis b = σ₂·û₂ (px),
 *   6 amp (exposure × A, signed), 7 atom (1-based serial in the frame),
 *   8–10 colour (0–1), 11 kind: the phase sign (±1), × 2 for a Gaussian
 *   concentric with its atom and isotropic (a radial one), × 3 for a
 *   Density_Mode bond term (radial about the bond midpoint, splatDensity.js).
 * @module sim/splat/splatProject
 */
import { perspScale } from '#sim/renderTransform.js';

export const INST_FLOATS = 12;
/** Anti-aliasing floor added to Σ', px² (the 3DGS low-pass). */
export const MIN_VAR_PX = 0.3;

/** @typedef {import('#sim/renderTransform.js').ViewTransform} ViewTransform */
/** @typedef {{ sx: number, sy: number, k: number, tx: number, ty: number }} Jacobian */
/** @typedef {{ sx: number, sy: number, k: number, xx: number, xy: number, yy: number }} Projected */

/**
 * Screen point, px per pm (K·s) and the perspective shear t of J at world point (x, y, z).
 * @param {ViewTransform} xf @param {number} x @param {number} y @param {number} z
 * @param {Jacobian} [out]
 * @returns {Jacobian}
 */
export function jacobianAt(xf, x, y, z, out = { sx: 0, sy: 0, k: 0, tx: 0, ty: 0 }) {
  const s = xf.persp ? perspScale(z, xf.focus[2], xf.camDist) : 1;
  const dx = x - xf.focus[0] - xf.panX,
    dy = y - xf.focus[1] - xf.panY;
  const K = xf.ppm * xf.zoom;
  out.sx = xf.cx + dx * K * s;
  out.sy = xf.cy + dy * K * s;
  out.k = K * s;
  const free = xf.persp && xf.camDist - (z - xf.focus[2]) > 0.15 * xf.camDist;
  const ds = free ? s / xf.camDist : 0;
  out.tx = dx * ds;
  out.ty = dy * ds;
  return out;
}

/**
 * Σ' = J·Σ·Jᵀ (px²) of a world covariance `c` (xx, xy, xz, yy, yz, zz, pm²)
 * under the Jacobian `j`, plus `extra` px² on the diagonal.
 * @param {ArrayLike<number>} c @param {Jacobian} j @param {number} [extra]
 * @param {Projected} [out]
 * @returns {Projected}
 */
export function projectCov(c, j, extra = 0, out = { sx: 0, sy: 0, k: 0, xx: 0, xy: 0, yy: 0 }) {
  const a = c[0],
    b = c[1],
    cc = c[2],
    d = c[3],
    e = c[4],
    f = c[5];
  const { tx, ty, k } = j;
  const k2 = k * k;
  out.sx = j.sx;
  out.sy = j.sy;
  out.k = k;
  out.xx = k2 * (a + 2 * tx * cc + tx * tx * f) + extra;
  out.xy = k2 * (b + tx * e + ty * cc + tx * ty * f);
  out.yy = k2 * (d + 2 * ty * e + ty * ty * f) + extra;
  return out;
}

/**
 * A 3D Gaussian (world mean `m`, covariance `c`) projected to its screen
 * ellipse at the shared Camera transform `xf`.
 * @param {ViewTransform} xf @param {ArrayLike<number>} m @param {ArrayLike<number>} c
 * @param {number} [extra]  screen variance added, px²
 */
export const projectGaussian = (xf, m, c, extra = 0) =>
  projectCov(c, jacobianAt(xf, m[0], m[1], m[2]), extra);

/**
 * Column density peak A (electrons per pm² at the Gaussian's depth) of
 * weight `w` projected to `p`.
 * @param {number} w @param {Projected} p
 */
export const columnPeak = (w, p) =>
  (w * p.k * p.k) / (2 * Math.PI * Math.sqrt(Math.max(1e-12, p.xx * p.yy - p.xy * p.xy)));

/**
 * σ-scaled principal axes [ax, ay, bx, by] (px) of a 2D covariance: a along
 * the larger eigenvalue, b ⟂ a.
 * @param {number} xx @param {number} xy @param {number} yy
 * @param {number[] | Float32Array} [out]  written at `at`
 * @param {number} [at]
 */
export function ellipseAxes(xx, xy, yy, out = [0, 0, 0, 0], at = 0) {
  const mid = 0.5 * (xx + yy);
  const rad = Math.hypot(0.5 * (xx - yy), xy);
  const l1 = mid + rad,
    l2 = Math.max(0, mid - rad);
  const tilted = Math.abs(xy) > 1e-12 * (xx + yy);
  let ux = tilted ? l1 - yy : xx >= yy ? 1 : 0,
    uy = tilted ? xy : xx >= yy ? 0 : 1;
  const n = Math.hypot(ux, uy);
  ux /= n;
  uy /= n;
  const s1 = Math.sqrt(l1),
    s2 = Math.sqrt(l2);
  out[at] = ux * s1;
  out[at + 1] = uy * s1;
  out[at + 2] = -uy * s2;
  out[at + 3] = ux * s2;
  return out;
}

/**
 * Write record `i` of a projected Gaussian.
 * @param {Float32Array} out @param {number} i @param {Projected} p
 * @param {number} amp @param {number} atom @param {number[]} rgb  0–1
 * @param {number} kind  phase sign, × 2 when radial
 */
export function writeRecord(out, i, p, amp, atom, rgb, kind) {
  const o = i * INST_FLOATS;
  out[o] = p.sx;
  out[o + 1] = p.sy;
  ellipseAxes(p.xx, p.xy, p.yy, out, o + 2);
  out[o + 6] = amp;
  out[o + 7] = atom;
  out[o + 8] = rgb[0];
  out[o + 9] = rgb[1];
  out[o + 10] = rgb[2];
  out[o + 11] = kind;
}
