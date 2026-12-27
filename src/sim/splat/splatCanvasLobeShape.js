/**
 * Silhouette geometry and surface gradient of the Canvas fallback's lobe
 * pass (split from splatCanvasLobes.js; canvas-first-ui task 23.1, Req
 * 31.3, 31.5; design §24).
 *
 * - `createOutline`: a part's screen polygon at a level, from its shape's
 *   precomputed contour (splatLobeContour.js `contourAt`, the two nearest
 *   tilts interpolated) turned by the lobe axis's screen angle and scaled to
 *   its size about the nucleus, or for a part with no shape (a d orbital)
 *   the ellipse of its moment σ axes where its windowed kernel crosses the
 *   level (splatLobeStyle.js `isoRadius`); reused buffers, no allocation.
 *   `inset` moves the polygon a few px inward (the − phase's inner rim).
 * - `lobeStops`: the stops of a unit radial gradient that shades a lobe
 *   like the WebGPU surface (splatLobeShade.js on a unit sphere's normals),
 *   its highlight `HL` toward the key light in screen space.
 * @module sim/splat/splatCanvasLobeShape
 */
import { CONTOUR_RAYS, contourAt } from '#sim/splat/splatLobeContour.js';
import { LOBE_STYLE as S, isoRadius } from '#sim/splat/splatLobeStyle.js';
import { LOBE_LIGHT, lobeShade, shadeColour } from '#sim/splat/splatLobeShade.js';

/** Highlight of the unit gradient (toward the key light) and the gradient's radius from it. */
export const HL = [LOBE_LIGHT.key[0] * 0.55, LOBE_LIGHT.key[1] * 0.55];
export const SPAN = 1 + Math.hypot(HL[0], HL[1]);
const clamp01 = (/** @type {number} */ v) => Math.min(1, Math.max(0, v));
/** CSS rgba of a 0–1 colour. @param {number[]} c @param {number} [a] */
export const css = (c, a = 1) =>
  `rgba(${c.map((v) => Math.round(255 * clamp01(v))).join(',')},${a})`;

/**
 * Stops [offset, colour] of a lobe's surface gradient in colour `c` (0–1): the shade of a unit
 * sphere's normal along the ray from the highlight away from the light, its opacity from
 * `core` at the centre to `fill` at the rim.
 * @param {number[]} c @returns {[number, string][]}
 */
export function lobeStops(c) {
  const h = Math.hypot(HL[0], HL[1]);
  return [0, 0.2, 0.4, 0.6, 0.8, 1].map((s) => {
    const x = HL[0] * (1 - (s * SPAN) / h),
      y = HL[1] * (1 - (s * SPAN) / h);
    const l = Math.hypot(x, y),
      r = Math.min(1, l);
    const N = [x / Math.max(1, l), y / Math.max(1, l), Math.sqrt(1 - r * r)];
    const { shade, glint } = lobeShade(N);
    return [s, css(shadeColour(c, shade, glint), S.fill + (S.core - S.fill) * (1 - r * r))];
  });
}

/** A part's screen polygon builder over reused buffers. */
export function createOutline() {
  const tmp = new Float32Array(2 * CONTOUR_RAYS);
  const pts = new Float32Array(2 * CONTOUR_RAYS);
  return {
    pts,
    /**
     * Screen polygon (px) of part `b` of the lobe records `d` at `level` into `pts`; false when
     * the part does not reach it. @param {Float32Array} d @param {number} b @param {number} level
     */
    outline(d, b, level) {
      if (d[b + 19] >= 0) {
        if (!contourAt(d[b + 19], d[b + 11] < 0 ? 1 : 0, d[b + 30], level, tmp)) return false;
        const c = d[b + 28] * d[b + 31],
          s = d[b + 29] * d[b + 31];
        for (let i = 0; i < 2 * CONTOUR_RAYS; i += 2) {
          pts[i] = d[b + 26] + c * tmp[i] - s * tmp[i + 1];
          pts[i + 1] = d[b + 27] + s * tmp[i] + c * tmp[i + 1];
        }
        return true;
      }
      const r = isoRadius(d[b + 6], level);
      if (!(r > 0)) return false;
      for (let i = 0; i < CONTOUR_RAYS; i++) {
        const u = Math.cos((2 * Math.PI * i) / CONTOUR_RAYS),
          v = Math.sin((2 * Math.PI * i) / CONTOUR_RAYS);
        pts[2 * i] = d[b] + r * (d[b + 2] * u + d[b + 4] * v);
        pts[2 * i + 1] = d[b + 1] + r * (d[b + 3] * u + d[b + 5] * v);
      }
      return true;
    },
    /**
     * Move `pts` `gap` px inward along each vertex's normal (the − phase's inner rim line, task
     * 23.3), the inward side from the polygon's orientation. @param {number} gap
     */
    inset(gap) {
      const N = CONTOUR_RAYS;
      let A = 0;
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        A += pts[2 * i] * pts[2 * j + 1] - pts[2 * j] * pts[2 * i + 1];
      }
      const sg = A >= 0 ? gap : -gap;
      tmp.set(pts);
      for (let i = 0; i < N; i++) {
        const [a, b] = [(i + N - 1) % N, (i + 1) % N];
        const tx = tmp[2 * b] - tmp[2 * a],
          ty = tmp[2 * b + 1] - tmp[2 * a + 1];
        const tl = Math.hypot(tx, ty) || 1;
        pts[2 * i] = tmp[2 * i] - (ty / tl) * sg;
        pts[2 * i + 1] = tmp[2 * i + 1] + (tx / tl) * sg;
      }
    },
    /**
     * Trace `pts` as a closed path on `g`, each point (p − o)·sc.
     * @param {any} g @param {number} ox @param {number} oy @param {number} sc
     */
    trace(g, ox, oy, sc) {
      g.beginPath();
      g.moveTo((pts[0] - ox) * sc, (pts[1] - oy) * sc);
      for (let i = 2; i < 2 * CONTOUR_RAYS; i += 2)
        g.lineTo((pts[i] - ox) * sc, (pts[i + 1] - oy) * sc);
      g.closePath();
    },
  };
}
