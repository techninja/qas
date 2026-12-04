/**
 * Density_Mode records of the Canvas fallback (split from splatCanvas.js in
 * task 23.5; Req 21.2, 30.11): the WebGPU path's records (splatProject.js)
 * drawn with the Canvas 2D API into the half-resolution cloud buffer, per
 * atom one radial gradient for its radial Gaussians and one elliptical
 * sprite per other Gaussian under the ellipse's affine transform (profiles
 * and negative weights: splatGradient.js). Atoms combine with `lighten`
 * (task 23.3, the caller sets it): the opacities as 1 − (1 − a)(1 − b), the
 * colours the per-channel max where both draw, order-independent. With every
 * atom near-opaque at its own peak (the display mapping, task 23.2) it
 * saturates as WebGPU's mapping of the summed column does, where `lighter`
 * blew overlaps out to white, and its colour stays between the atoms' own,
 * where `screen` (task 23.2) whitened the overlaps: modelled on the CPU
 * against the WebGPU mapping, the mean ΔE of H₂O, NH₃ and CH₄ fell from
 * 5.8–10.4 to 3.4–7.0 and their mean excess relative luminance from
 * 0.024–0.079 to 0.004–0.016 (`.check/cfui-23.3/densityComposite.out`).
 * The bond terms, increments over the atoms' column, are then added with
 * `lighter`. The ellipse sprite is the kernel's opacity written per pixel,
 * cached per colour (each record's own, so phase colours show) and scaled by
 * `globalAlpha`; unlike a gradient it is not dithered, so a dozen
 * overlapping ellipses show no crosshatch.
 * @module sim/splat/splatCanvasDensity
 */
import { INST_FLOATS } from '#sim/splat/splatProject.js';
import { KERNEL_R } from '#sim/splat/splatShaders.js';
import { ELLIPSE_GAIN, atomPlan, ellipseProfile } from '#sim/splat/splatGradient.js';
import { paint, quant } from '#sim/splat/splatSurface.js';

/** Sprite size, px. */
export const SPRITE_PX = 64;
/** Sprites and gradients kept before the cache is emptied. */
const CACHE_MAX = 512;
const H = SPRITE_PX / 2;

/** @param {number} res  resolution of the cloud buffer, a fraction of the canvas */
export function createCanvasDensity(res) {
  /** @type {Map<string, CanvasImageSource | CanvasGradient>} */
  const cache = new Map();
  /** Cached ellipse sprite in colour `rgb`. @param {number[]} rgb */
  const sprite = (rgb) => {
    const k = `e|${rgb.join(',')}`;
    let sp = /** @type {CanvasImageSource | undefined} */ (cache.get(k));
    if (sp) return sp;
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(k, (sp = paint(rgb, ellipseProfile, SPRITE_PX)));
    return sp;
  };
  /**
   * Cached radial gradient (radius 1) through the stops `alphas` in colour `rgb`: cheap to
   * build as the charge and blur change it, and one fill per atom, so its dither stays faint.
   * @param {any} g @param {number[]} alphas @param {number[]} rgb
   */
  const gradient = (g, alphas, rgb) => {
    const q = alphas.map(quant);
    const k = `r|${rgb.join(',')}|${q.join(',')}`;
    let gr = /** @type {CanvasGradient | undefined} */ (cache.get(k));
    if (gr) return gr;
    if (cache.size >= CACHE_MAX) cache.clear();
    gr = /** @type {CanvasGradient} */ (g.createRadialGradient(0, 0, 0, 0, 0, 1));
    const c = rgb.join(',');
    q.forEach((a, s) => gr?.addColorStop(s / (q.length - 1), `rgba(${c},${a / 255})`));
    cache.set(k, gr);
    return gr;
  };
  /** Colour of record offset `b`, quantised to 16 levels a channel. @param {Float32Array} d @param {number} b */
  const colour = (d, b) =>
    [8, 9, 10].map((c) => Math.round(Math.min(1, Math.max(0, d[b + c])) * 15) * 17);
  /** Draw atom records [i, j) of the `n` in `d` (radial first); each ellipse in its own colour. @param {any} g @param {Float32Array} d @param {number} i @param {number} j @param {number} n */
  const drawAtom = (g, d, i, j, n) => {
    const plan = atomPlan(d, i, j, n);
    const r = plan.radial;
    if (r) {
      g.globalAlpha = 1;
      g.setTransform(r.reach * res, 0, 0, r.reach * res, r.x * res, r.y * res);
      g.fillStyle = gradient(g, r.alphas, colour(d, i * INST_FLOATS));
      g.fillRect(-1, -1, 2, 2);
    }
    for (const e of plan.ellipses) {
      const ellipse = sprite(colour(d, e.at));
      const b = e.at;
      const s = (KERNEL_R * res) / H;
      g.globalAlpha = Math.min(1, e.peak * ELLIPSE_GAIN);
      const [ax, ay, bx, by] = [2, 3, 4, 5].map((k) => d[b + k] * s);
      g.setTransform(ax, ay, bx, by, d[b] * res, d[b + 1] * res);
      const f = e.reach / KERNEL_R; // the part of the sprite inside the drawn reach
      const [o, w] = [H * (1 - f), 2 * H * f];
      g.drawImage(ellipse, o, o, w, w, -H * f, -H * f, w, w);
    }
  };
  return {
    /**
     * Draw the records into the cloud buffer `g` (`lighten` set by the caller), atom by atom.
     * @param {any} g @param {Float32Array} data @param {number} count
     */
    draw(g, data, count) {
      for (let i = 0; i < count;) {
        let j = i + 1;
        while (j < count && data[j * INST_FLOATS + 7] === data[i * INST_FLOATS + 7]) j++;
        // The bond terms come last: each is an increment over the atoms' column, added as is.
        if (Math.abs(data[i * INST_FLOATS + 11]) > 2.5) g.globalCompositeOperation = 'lighter';
        drawAtom(g, data, i, j, count);
        i = j;
      }
      g.globalAlpha = 1;
    },
    clear: () => cache.clear(),
  };
}
