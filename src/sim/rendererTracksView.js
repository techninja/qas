/**
 * The Track_Renderer's projection (subatomic-expansion task 3.28; split from
 * rendererTracks.js): a track segment or point in box pm to canvas px through
 * the drawn view, as the atoms and the particle sprites are drawn. The first
 * point is wrapped about the view centre by the minimum image (as
 * `spritePoints` wraps a particle) and the second takes the same shift, so a
 * segment is never torn; the kernel already breaks a track at a periodic
 * face. The 2D orthographic and the 3D perspective projections are the
 * view's `worldToScreen` (renderTransform.js), inlined, since the pass runs
 * them for up to 16 384 segments a frame. One frame object is reused: no
 * allocation per frame or per segment.
 * @module sim/rendererTracksView
 */
import { mic } from '#sim/renderCull.js';

/** px off the canvas a segment end may lie and still be drawn. */
const MARGIN = 24;

const f = {
  /** Box size, wrap centre, the projection terms, canvas size. */
  W: 0,
  H: 0,
  D: 0,
  c0: 0,
  c1: 0,
  c2: 0,
  cx: 0,
  cy: 0,
  fx: 0,
  fy: 0,
  fz: 0,
  k: 1, // prettier-ignore
  persp: false,
  cam: 1,
  w: 0,
  h: 0,
  /** Scratch for one segment (rays). */
  tmp: new Float32Array(4),
  /**
   * Project the segment `src[o … o+5]` (x0, y0, z0, x1, y1, z1) into `dst[p …
   * p+3]` (sx0, sy0, sx1, sy1); false when it lies wholly off the canvas.
   * @param {ArrayLike<number>} src @param {number} o @param {Float32Array} dst @param {number} p
   */
  segment(src, o, dst, p) {
    const x0 = src[o];
    const y0 = src[o + 1];
    const z0 = src[o + 2];
    const dx = f.c0 + mic(x0 - f.c0, f.W) - x0;
    const dy = f.c1 + mic(y0 - f.c1, f.H) - y0;
    const dz = f.D > 0 ? f.c2 + mic(z0 - f.c2, f.D) - z0 : -z0;
    const z1 = src[o + 5] + dz;
    const s0 = f.persp ? f.cam / Math.max(0.15 * f.cam, f.cam - (z0 + dz - f.fz)) : 1;
    const s1 = f.persp ? f.cam / Math.max(0.15 * f.cam, f.cam - (z1 - f.fz)) : 1;
    const ax = f.cx + (x0 + dx - f.fx) * f.k * s0;
    const ay = f.cy + (y0 + dy - f.fy) * f.k * s0;
    const bx = f.cx + (src[o + 3] + dx - f.fx) * f.k * s1;
    const by = f.cy + (src[o + 4] + dy - f.fy) * f.k * s1;
    if (Math.max(ax, bx) < -MARGIN || Math.min(ax, bx) > f.w + MARGIN) return false;
    if (Math.max(ay, by) < -MARGIN || Math.min(ay, by) > f.h + MARGIN) return false;
    dst[p] = ax;
    dst[p + 1] = ay;
    dst[p + 2] = bx;
    dst[p + 3] = by;
    return true;
  },
  /**
   * The canvas point of `src[o … o+2]`, or null off the canvas.
   * @param {ArrayLike<number>} src @param {number} o
   */
  point(src, o) {
    const pt = [src[o], src[o + 1], src[o + 2], src[o], src[o + 1], src[o + 2]];
    return f.segment(pt, 0, f.tmp, 0) ? [f.tmp[0], f.tmp[1]] : null;
  },
};

/**
 * The projection of view `view` (renderView.js `buildView`) on a `w` × `h` canvas.
 * @param {{ box: number[], center?: number[], focus: number[], xf: any }} view
 * @param {number} w @param {number} h
 */
export function trackFrame(view, w, h) {
  const xf = view.xf;
  const c = view.center ?? view.focus;
  [f.W, f.H, f.D] = view.box;
  [f.c0, f.c1, f.c2] = [c[0], c[1], c[2] ?? 0];
  [f.cx, f.cy, f.k, f.persp, f.cam] = [xf.cx, xf.cy, xf.ppm * xf.zoom, Boolean(xf.persp), xf.camDist]; // prettier-ignore
  [f.fx, f.fy, f.fz] = [xf.focus[0] + xf.panX, xf.focus[1] + xf.panY, xf.focus[2]];
  [f.w, f.h] = [w, h];
  return f;
}
