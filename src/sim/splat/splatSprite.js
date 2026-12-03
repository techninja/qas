/**
 * Sprites of the Canvas fallback (splatCanvas.js): a template's density
 * projected along one of its frame axes (the one closest to the view axis)
 * onto the plane of the other two, splatted with the same windowed Gaussian
 * and tone map as the WebGPU path (splatShaders.js), coloured, and cached per
 * template, axis and colour.
 * @module sim/splat/splatSprite
 */
import { KERNEL_NORM, KERNEL_R, kernel, toneAlpha } from '#sim/splat/splatShaders.js';

/** Sprite size, px. */
export const SPRITE_PX = 64;
/** Sprites kept before the cache is emptied. */
const CACHE_MAX = 512;
/** The two template axes a sprite spans, by the axis it is projected along. */
export const PLANE = Object.freeze([
  [1, 2],
  [0, 2],
  [0, 1],
]);

/** @typedef {import('#sim/splat/splatTemplates.js').SplatTemplate} SplatTemplate */
/** @typedef {{ image: CanvasImageSource, pmPerPx: number }} Sprite */

/**
 * Tone-mapped opacity (0–1, row-major SPRITE_PX²) of a template's column
 * density projected along template axis `axis`, and the sprite's pm per px.
 * @param {SplatTemplate} t @param {number} exposure  pm² per electron @param {number} [axis]
 */
export function spriteAlpha(t, exposure, axis = 1) {
  const S = SPRITE_PX;
  const [ua, va] = PLANE[axis];
  // Past 2⟨r⟩ an H 1s column is under 3 % opaque after the tone map: clip there.
  const half = Math.min(t.extent, 2 * t.meanR) + 2 * t.sigma;
  const pmPerPx = (2 * half) / S;
  const D = new Float32Array(S * S);
  const sPx = Math.max(0.7, t.sigma / pmPerPx);
  const sPm = sPx * pmPerPx;
  const r = Math.ceil(KERNEL_R * sPx);
  for (let i = 0; i < t.points.length; i += 4) {
    const cx = t.points[i + ua] / pmPerPx + S / 2,
      cy = t.points[i + va] / pmPerPx + S / 2;
    const amp = (exposure * t.points[i + 3]) / (2 * Math.PI * KERNEL_NORM * sPm * sPm);
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(S, cy + r); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(S, cx + r); x++) {
        D[y * S + x] += amp * kernel(((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) / (sPx * sPx));
      }
    }
  }
  return { alpha: D.map(toneAlpha), pmPerPx };
}

/**
 * A 2D-drawable surface of `w`×`h` px (OffscreenCanvas where available).
 * @param {number} w @param {number} [h]
 */
export const surface = (w, h = w) =>
  typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(w, h)
    : Object.assign(document.createElement('canvas'), { width: w, height: h });

/**
 * Sprite cache.
 * @param {number} exposure
 */
export function createSpriteCache(exposure) {
  /** @type {Map<string, Sprite>} */
  const cache = new Map();
  /** @type {Map<string, ReturnType<typeof spriteAlpha>>} */
  const alphas = new Map();
  return {
    /**
     * Sprite of template `t` projected along `axis`, in colour `rgb` (0–1, quantized to 1/16).
     * @param {SplatTemplate} t @param {number} axis @param {number[]} rgb
     * @returns {Sprite}
     */
    get(t, axis, rgb) {
      const c = rgb.map((v) => Math.max(0, Math.round(Math.min(1, Math.max(0, v)) * 16) * 16 - 1));
      const key = `${t.key}|${axis}|${c.join(',')}`;
      let sp = cache.get(key);
      if (sp) return sp;
      if (cache.size >= CACHE_MAX) cache.clear();
      const ak = `${t.key}|${axis}`;
      let a = alphas.get(ak);
      if (!a) alphas.set(ak, (a = spriteAlpha(t, exposure, axis)));
      const S = SPRITE_PX;
      const canvas = surface(S);
      const g = /** @type {any} */ (canvas).getContext('2d');
      const img = g.createImageData(S, S);
      for (let i = 0; i < S * S; i++) img.data.set([c[0], c[1], c[2], a.alpha[i] * 255], 4 * i);
      g.putImageData(img, 0, 0);
      cache.set(key, (sp = { image: canvas, pmPerPx: a.pmPerPx }));
      return sp;
    },
    clear: () => (cache.clear(), alphas.clear()),
  };
}
