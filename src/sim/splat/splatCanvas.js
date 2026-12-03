/**
 * Canvas fallback of the Splat_Renderer (Req 21.2, 30.11): the WebGPU path's
 * records (splatProject.js) drawn with the Canvas 2D API, per atom one radial
 * gradient for its radial Gaussians and one elliptical sprite per other
 * Gaussian under the ellipse's affine transform, added with `lighter` so
 * overlapping clouds add up (profiles and negative weights: splatGradient.js).
 * The ellipse sprite is the kernel's opacity written per pixel, cached per
 * colour (each record's own, so the Orbitals_Mode phase colours show) and
 * scaled by `globalAlpha`; unlike a gradient it is not dithered,
 * so a dozen overlapping lobes show no crosshatch. The soft clouds are drawn
 * at `RES` of the canvas resolution and scaled up, a quarter of the fill.
 * `frame(data, count, 'lobes')` draws Orbitals_Mode lobe records instead
 * (splatLobes.js): their fills with `lighten` (a per-channel max) and then
 * their rims at full resolution (splatCanvasLobes.js, task 21.5).
 * @module sim/splat/splatCanvas
 */
import { INST_FLOATS } from '#sim/splat/splatProject.js';
import { KERNEL_R } from '#sim/splat/splatShaders.js';
import { ELLIPSE_GAIN, atomPlan, ellipseProfile } from '#sim/splat/splatGradient.js';
import { paint, quant, surface } from '#sim/splat/splatSurface.js';
import { createCanvasLobes } from '#sim/splat/splatCanvasLobes.js';

export { surface };
/** Resolution of the cloud buffer, a fraction of the canvas. */
export const RES = 0.5;
/** Sprite size, px. */
export const SPRITE_PX = 64;
/** Sprites and gradients kept before the cache is emptied. */
const CACHE_MAX = 512;
const H = SPRITE_PX / 2;

/**
 * @param {HTMLCanvasElement} canvas
 * @returns {{ frame: (data: Float32Array, count: number, kind?: 'density' | 'lobes') => boolean,
 *   resize: () => void, destroy: () => void, lost: () => boolean, adapter: null }}
 */
export function createCanvasSplat(canvas) {
  const ctx = canvas.getContext('2d');
  const lobes = createCanvasLobes(RES);
  /** @type {any} */ let buf = null;
  /** @type {any} */ let g = null;
  /** @type {Map<string, CanvasImageSource | CanvasGradient>} */
  const cache = new Map();
  const resize = () => {
    const w = Math.max(1, Math.ceil(canvas.width * RES)),
      h = Math.max(1, Math.ceil(canvas.height * RES));
    if (buf && buf.width === w && buf.height === h) return;
    buf = surface(w, h);
    g = buf.getContext('2d');
    cache.clear();
  };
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
   * @param {number[]} alphas @param {number[]} rgb
   */
  const gradient = (alphas, rgb) => {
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
  /** Draw atom records [i, j) of the `n` in `d` (radial first); each ellipse in its own colour (its phase). @param {Float32Array} d @param {number} i @param {number} j @param {number} n */
  const drawAtom = (d, i, j, n) => {
    const plan = atomPlan(d, i, j, n);
    const r = plan.radial;
    if (r) {
      g.globalAlpha = 1;
      g.setTransform(r.reach * RES, 0, 0, r.reach * RES, r.x * RES, r.y * RES);
      g.fillStyle = gradient(r.alphas, colour(d, i * INST_FLOATS));
      g.fillRect(-1, -1, 2, 2);
    }
    for (const e of plan.ellipses) {
      const ellipse = sprite(colour(d, e.at));
      const b = e.at;
      const s = (KERNEL_R * RES) / H;
      g.globalAlpha = Math.min(1, e.peak * ELLIPSE_GAIN);
      const [ax, ay, bx, by] = [2, 3, 4, 5].map((k) => d[b + k] * s);
      g.setTransform(ax, ay, bx, by, d[b] * RES, d[b + 1] * RES);
      const f = e.reach / KERNEL_R; // the part of the sprite inside the drawn reach
      const [o, w] = [H * (1 - f), 2 * H * f];
      g.drawImage(ellipse, o, o, w, w, -H * f, -H * f, w, w);
    }
  };
  return {
    adapter: null,
    lost: () => !ctx,
    frame(data, count, kind = 'density') {
      if (!ctx) return false;
      resize();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.clearRect(0, 0, buf.width, buf.height);
      g.globalCompositeOperation = kind === 'lobes' ? 'lighten' : 'lighter';
      if (kind === 'lobes') lobes.fills(g, data, count);
      else
        for (let i = 0; i < count;) {
          let j = i + 1;
          while (j < count && data[j * INST_FLOATS + 7] === data[i * INST_FLOATS + 7]) j++;
          drawAtom(data, i, j, count);
          i = j;
        }
      g.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(buf, 0, 0, canvas.width, canvas.height);
      if (kind === 'lobes') lobes.rims(ctx, data, count);
      return true;
    },
    resize,
    destroy() {
      cache.clear();
      lobes.clear();
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
