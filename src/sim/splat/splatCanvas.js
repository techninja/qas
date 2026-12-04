/**
 * Canvas fallback of the Splat_Renderer (Req 21.2, 30.11): the WebGPU path's
 * records drawn with the Canvas 2D API into a cloud buffer at `RES` of the
 * canvas resolution, scaled up onto the canvas (a quarter of the fill).
 * - `frame(data, count)` (Density_Mode): the records, per atom a radial
 *   gradient and ellipse sprites, combined with `lighten`, the bond terms
 *   added with `lighter` (splatCanvasDensity.js, tasks 21.4, 23.2 and 23.3).
 * - `frame(data, count, 'lobes')` (Orbitals_Mode): the lobe records
 *   (splatLobes.js), their silhouette fills with `lighten` (a per-channel
 *   max), then at full resolution their rims and the owning − bodies over
 *   what is under them (splatCanvasLobes.js, tasks 21.5, 23.1 and 23.3).
 * - `frame(data, count, 'combined', lobes)` (Combined_Mode, task 23.5): the
 *   lobes as above, then the Density_Mode records `data` into the cloud
 *   buffer and that at `BACKDROP.alpha` under them (`destination-over`,
 *   splatBackdrop.js): the same picture as drawing the backdrop first,
 *   except that the owning − bodies' cut-outs no longer erase it.
 * @module sim/splat/splatCanvas
 */
import { surface } from '#sim/splat/splatSurface.js';
import { createCanvasLobes } from '#sim/splat/splatCanvasLobes.js';
import { createCanvasDensity } from '#sim/splat/splatCanvasDensity.js';
import { BACKDROP } from '#sim/splat/splatBackdrop.js';

export { surface };
export { SPRITE_PX } from '#sim/splat/splatCanvasDensity.js';
/** Resolution of the cloud buffer, a fraction of the canvas. */
export const RES = 0.5;

/**
 * @param {HTMLCanvasElement} canvas
 * @returns {{ frame: (data: Float32Array, count: number,
 *   kind?: 'density' | 'lobes' | 'combined', lobes?: { data: Float32Array, count: number }) => boolean,
 *   resize: () => void, destroy: () => void, lost: () => boolean, adapter: null }}
 */
export function createCanvasSplat(canvas) {
  const ctx = canvas.getContext('2d');
  const lobes = createCanvasLobes(RES);
  const density = createCanvasDensity(RES);
  /** @type {any} */ let buf = null;
  /** @type {any} */ let g = null;
  const resize = () => {
    const w = Math.max(1, Math.ceil(canvas.width * RES)),
      h = Math.max(1, Math.ceil(canvas.height * RES));
    if (buf && buf.width === w && buf.height === h) return;
    buf = surface(w, h);
    g = buf.getContext('2d');
    density.clear();
  };
  const begin = () => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, buf.width, buf.height);
    g.globalCompositeOperation = 'lighten';
  };
  return {
    adapter: null,
    lost: () => !ctx,
    frame(data, count, kind = 'density', lo) {
      if (!ctx) return false;
      resize();
      const both = kind === 'combined';
      const [ld, lc] = both ? [lo?.data ?? data, lo?.count ?? 0] : [data, count];
      const lobed = both || kind === 'lobes';
      begin();
      if (lobed) lobes.fills(g, ld, lc);
      else density.draw(g, data, count);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(buf, 0, 0, canvas.width, canvas.height);
      if (lobed) lobes.compose(ctx, ld, lc);
      if (both) {
        // Combined_Mode (task 23.5): the density at the backdrop's opacity, drawn under the
        // lobes (`destination-over`), so the − phase's cut-outs of `compose` keep the backdrop.
        begin();
        density.draw(g, data, count);
        ctx.save();
        [ctx.globalCompositeOperation, ctx.globalAlpha] = ['destination-over', BACKDROP.alpha];
        ctx.drawImage(buf, 0, 0, canvas.width, canvas.height);
        ctx.restore();
      }
      return true;
    },
    resize,
    destroy() {
      density.clear();
      lobes.clear();
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
