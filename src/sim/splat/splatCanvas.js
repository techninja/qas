/**
 * Canvas fallback of the Splat_Renderer (Req 21.2): the same instances and
 * orbital templates as the WebGPU path, drawn with the Canvas 2D API, one
 * cached sprite (splatSprite.js) per instance, projected along the frame axis
 * nearest the view axis, placed by the other two frame axes (an affine
 * approximation of the 3D frame) and added with `lighter` compositing, so bonded and
 * overlapping clouds still add up. The clouds are soft, so they are drawn
 * into a buffer at `RES` of the canvas resolution and scaled up, a quarter
 * of the fill. The level of detail, the per-point splats and the slab blur
 * are GPU-only; the slab dim applies.
 * @module sim/splat/splatCanvas
 */
import { INST_FLOATS } from '#sim/splat/splatFrame.js';
import { PLANE, SPRITE_PX, createSpriteCache, surface } from '#sim/splat/splatSprite.js';

/** Resolution of the cloud buffer, a fraction of the canvas. */
export const RES = 0.5;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ registry: import('#sim/splat/splatRegistry.js').SplatRegistry, exposure: number }} o
 * @returns {{ frame: (data: Float32Array, count: number) => boolean, resize: () => void,
 *   destroy: () => void, lost: () => boolean, adapter: null }}
 */
export function createCanvasSplat(canvas, o) {
  const ctx = canvas.getContext('2d');
  const sprites = createSpriteCache(o.exposure);
  const H = SPRITE_PX / 2;
  /** @type {any} */
  let buf = null;
  /** @type {any} */
  let g = null;
  const resize = () => {
    const [w, h] = [
      Math.max(1, Math.ceil(canvas.width * RES)),
      Math.max(1, Math.ceil(canvas.height * RES)),
    ];
    if (buf && buf.width === w && buf.height === h) return;
    buf = surface(w, h);
    g = buf.getContext('2d');
  };
  return {
    adapter: null,
    lost: () => !ctx,
    frame(data, count) {
      if (!ctx) return false;
      resize();
      o.registry.takeDirty();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, buf.width, buf.height);
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < count; i++) {
        const b = i * INST_FLOATS;
        const t = o.registry.bySlot[data[b + 3]];
        if (!t?.points.length) continue;
        // Project along the frame axis closest to the view axis (largest |z|), so the
        // sprite plane is the one most nearly facing the viewer.
        const zs = [data[b + 6], data[b + 10], data[b + 14]].map(Math.abs);
        const axis = zs.indexOf(Math.max(...zs));
        const [ua, va] = PLANE[axis].map((k) => b + 4 + 4 * k);
        const sp = sprites.get(t, axis, [data[b + 16], data[b + 17], data[b + 18]]);
        const s = data[b + 2] * sp.pmPerPx * RES; // buffer px per sprite px
        g.globalAlpha = Math.min(1, data[b + 11]);
        const [x, y] = [data[b] * RES, data[b + 1] * RES];
        g.setTransform(data[ua] * s, data[ua + 1] * s, data[va] * s, data[va + 1] * s, x, y);
        g.drawImage(sp.image, -H, -H);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(buf, 0, 0, canvas.width, canvas.height);
      return true;
    },
    resize,
    destroy() {
      sprites.clear();
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
