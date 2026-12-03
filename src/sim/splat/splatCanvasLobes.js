/**
 * Orbitals_Mode lobe pass of the Canvas fallback (canvas-first-ui task 21.5,
 * design §23; records: splatLobes.js; look: splatLobeStyle.js).
 *
 * - fills: each lobe part is a sprite of its fill profile (its normalised
 *   density n = n₀·profile through `lobeFill`), cached per colour (16 levels
 *   a channel), n₀ (1/32) and blur (1/8), drawn under the part's ellipse
 *   transform into the half-resolution cloud buffer with `lighten`
 *   compositing (a per-channel max: the caller sets it), × its keep;
 * - rims: after the buffer is drawn onto the canvas, each part's iso line is
 *   stroked as an ellipse at full resolution (`rimPx` either side), so it
 *   stays as thin as on WebGPU at any zoom.
 * @module sim/splat/splatCanvasLobes
 */
import { KERNEL_R } from '#sim/splat/splatShaders.js';
import { LOBE_FLOATS } from '#sim/splat/splatLobes.js';
import {
  LOBE_STYLE as S,
  isoRadius,
  lighten,
  lobeFill,
  lobeProfile,
} from '#sim/splat/splatLobeStyle.js';
import { paint } from '#sim/splat/splatSurface.js';

/** Lobe sprite size, px. */
export const LOBE_SPRITE_PX = 96;
const H = LOBE_SPRITE_PX / 2;
const CACHE_MAX = 512;
const LEVELS = 32;
const BLURS = 8;
/** Opacity below which nothing is drawn: half an 8-bit level. */
const FADE = 0.5 / 255;
const clamp01 = (/** @type {number} */ v) => Math.min(1, Math.max(0, v));

/**
 * Radius (σ) inside which a part of peak `n0` at slab blur `blur` has any fill.
 * @param {number} n0 @param {number} blur
 */
export const fillReach = (n0, blur) => {
  const low = Math.min(S.glowIso - S.soft, S.iso - S.soft - S.blurSoft * blur);
  const r = isoRadius(n0, Math.max(1e-3, low));
  return r > 0 ? Math.min(KERNEL_R, r + 0.15) : 0;
};

/** @param {number} res  resolution of the cloud buffer, a fraction of the canvas */
export function createCanvasLobes(res) {
  /** @type {Map<string, CanvasImageSource>} */
  const cache = new Map();
  /** Cached fill sprite. @param {number[]} rgb  0–255 @param {number} n0 @param {number} blur */
  const sprite = (rgb, n0, blur) => {
    const nq = Math.round(n0 * LEVELS) / LEVELS,
      bq = Math.round(blur * BLURS) / BLURS;
    const k = `${rgb.join(',')}|${nq}|${bq}`;
    let sp = cache.get(k);
    if (sp) return sp;
    if (cache.size >= CACHE_MAX) cache.clear();
    const at = (/** @type {number} */ rho) =>
      lobeFill(nq * lobeProfile((KERNEL_R * rho) ** 2), 1, bq);
    cache.set(k, (sp = paint(rgb, at, LOBE_SPRITE_PX)));
    return sp;
  };
  return {
    /**
     * Draw the parts' fills into the cloud buffer `g` (its composite operation set by the caller).
     * @param {any} g @param {Float32Array} d @param {number} count
     */
    fills(g, d, count) {
      const s = (KERNEL_R * res) / H;
      for (let i = 0; i < count; i++) {
        const b = i * LOBE_FLOATS;
        const [n0, keep, blur] = [d[b + 6], d[b + 7], d[b + 12]];
        const reach = fillReach(n0, blur);
        if (!(reach > 0) || keep * lobeFill(n0, 1, blur) < FADE) continue;
        const rgb = [8, 9, 10].map((c) => Math.round(clamp01(d[b + c]) * 15) * 17);
        g.globalAlpha = clamp01(keep);
        g.setTransform(
          d[b + 2] * s,
          d[b + 3] * s,
          d[b + 4] * s,
          d[b + 5] * s,
          d[b] * res,
          d[b + 1] * res,
        );
        const f = reach / KERNEL_R;
        const [o, w] = [H * (1 - f), 2 * H * f];
        g.drawImage(sprite(rgb, n0, blur), o, o, w, w, -H * f, -H * f, w, w);
      }
    },
    /**
     * Stroke the parts' iso lines on the canvas `ctx` at full resolution.
     * @param {CanvasRenderingContext2D} ctx @param {Float32Array} d @param {number} count
     */
    rims(ctx, d, count) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.lineWidth = 2 * S.rimPx;
      for (let i = 0; i < count; i++) {
        const b = i * LOBE_FLOATS;
        const [n0, keep, blur] = [d[b + 6], d[b + 7], d[b + 12]];
        const a = keep * (1 - blur) * S.rim;
        const r = isoRadius(n0);
        if (a < FADE || !(r > 0)) continue;
        const [ax, ay, bx, by] = [d[b + 2], d[b + 3], d[b + 4], d[b + 5]];
        const lit = lighten([d[b + 8], d[b + 9], d[b + 10]], S.rimLight).map((v) =>
          Math.round(255 * clamp01(v)),
        );
        ctx.globalAlpha = clamp01(a);
        ctx.strokeStyle = `rgb(${lit.join(',')})`;
        ctx.beginPath();
        ctx.ellipse(
          d[b],
          d[b + 1],
          r * Math.hypot(ax, ay),
          r * Math.hypot(bx, by),
          Math.atan2(ay, ax),
          0,
          2 * Math.PI,
        );
        ctx.stroke();
      }
      ctx.restore();
    },
    clear: () => cache.clear(),
  };
}
