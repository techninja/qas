/**
 * 2D surfaces and sprites of the Canvas fallback (split from splatCanvas.js
 * for its lobe pass, splatCanvasLobes.js): an offscreen surface and a
 * circular sprite of one colour whose opacity follows a radial profile,
 * written per pixel (undithered, unlike a canvas gradient).
 * @module sim/splat/splatSurface
 */

/** An opacity as an 8-bit level. @param {number} a */
export const quant = (a) => Math.round(Math.min(1, Math.max(0, a)) * 255);

/** A 2D-drawable surface of `w`×`h` px (OffscreenCanvas where available). @param {number} w @param {number} [h] */
export const surface = (w, h = w) =>
  typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(w, h)
    : Object.assign(document.createElement('canvas'), { width: w, height: h });

/**
 * Sprite of `size` px in colour `rgb` (0–255) of the opacity `alphaAt(ρ)`, ρ
 * the radius over the sprite's half width (0 centre, 1 rim).
 * @param {number[]} rgb @param {(rho: number) => number} alphaAt @param {number} size
 */
export function paint(rgb, alphaAt, size) {
  const c = surface(size);
  const g = /** @type {any} */ (c).getContext('2d');
  const img = g.createImageData(size, size);
  const h = size / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const rho = Math.hypot(x + 0.5 - h, y + 0.5 - h) / h;
      img.data.set([...rgb, quant(rho < 1 ? alphaAt(rho) : 0)], 4 * (y * size + x));
    }
  g.putImageData(img, 0, 0);
  return c;
}
