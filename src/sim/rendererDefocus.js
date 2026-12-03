/**
 * Out-of-focus atom of the canvas renderer (canvas-first-ui Req 20.2): an
 * atom outside the Focal_Slab is drawn as a soft disc in its element colour,
 * wider and fainter the further it is from the focal plane. One radial
 * gradient and one fill per atom, no `ctx.filter` and no text, so it costs
 * less than the sharp atom it replaces.
 * @module sim/rendererDefocus
 */

/** Disc radius at blur 0 and its growth at blur 1, in drawn core radii. */
export const DEFOCUS_R0 = 1.3;
export const DEFOCUS_GROW = 1.1;

/** `rgba(…, a)` glow colour → the same colour at alpha 0, per element. @type {Map<string, string>} */
const clear = new Map();
const clearOf = (glow) => {
  let c = clear.get(glow);
  if (!c) clear.set(glow, (c = glow.replace(/[\d.]+\)\s*$/, '0)')));
  return c;
};

/**
 * Drawn radius (px) of an out-of-focus atom with core radius `coreR` and blur
 * `blur` (0–1, `slabFactor`).
 * @param {number} coreR @param {number} blur
 */
export const defocusRadius = (coreR, blur) => coreR * (DEFOCUS_R0 + DEFOCUS_GROW * blur);

/**
 * Draw an out-of-focus atom centred at (x, y).
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ color: string, glow: string }} el  the element (`ELEMENTS[symbol]`)
 * @param {number} x @param {number} y
 * @param {number} coreR  the sharp atom's core radius, px
 * @param {number} alpha  global alpha (the depth cue times 1 − dim)
 * @param {number} blur  0–1
 */
export function drawDefocused(ctx, el, x, y, coreR, alpha, blur) {
  const r = defocusRadius(coreR, blur);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, el.color);
  g.addColorStop(0.15 + 0.3 * (1 - blur), el.glow);
  g.addColorStop(1, clearOf(el.glow));
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}
