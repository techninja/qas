/**
 * The Emitter_Marker label and housing path (subatomic-expansion task 15.11;
 * split from `rendererEmitter.js`): a two-line label on dark glass, the title
 * in the source's colour (12 px) over the detail (11 px), under the housing,
 * or over it when it would leave the canvas, and kept 6 px inside the canvas.
 * @module sim/rendererEmitterLabel
 */
import { GLASS } from '#sim/rendererRadiation.js';

/** The label's type: the title and the detail. */
export const LABEL_FONTS = Object.freeze({
  title: '700 12px system-ui, sans-serif',
  detail: '500 11px system-ui, sans-serif',
});
const MUTED = 'rgb(203 213 225 / 92%)';
/** The label's height and its gap to the housing and the canvas edge, px. */
export const LABEL = Object.freeze({ h: 34, gap: 6, pad: 6 });

/** @typedef {{ x: number, y: number, w: number, h: number }} Rect canvas px */

/** A rounded rect path. @param {CanvasRenderingContext2D} ctx @param {Rect} r @param {number} radius */
export function rounded(ctx, r, radius) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(r.x, r.y, r.w, r.h, radius);
  else ctx.rect(r.x, r.y, r.w, r.h);
}

/**
 * Draw the label of the housing `body` on a `w` × `h` canvas; returns its rect.
 * @param {CanvasRenderingContext2D} ctx @param {Rect} body
 * @param {{ title: string, detail: string }} m @param {string} colour  the title's
 * @param {number} w @param {number} h
 * @returns {Rect}
 */
export function drawLabel(ctx, body, m, colour, w, h) {
  const { gap, pad } = LABEL;
  ctx.font = LABEL_FONTS.title;
  const tw = ctx.measureText(m.title).width;
  ctx.font = LABEL_FONTS.detail;
  const lw = Math.max(tw, ctx.measureText(m.detail).width) + 2 * pad;
  const r = { x: Math.max(gap, Math.min(body.x, w - lw - gap)), y: body.y + body.h + gap, w: lw, h: LABEL.h }; // prettier-ignore
  if (r.y + r.h > h - gap) r.y = body.y - r.h - gap;
  rounded(ctx, r, 6);
  ctx.fillStyle = GLASS;
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = colour;
  ctx.font = LABEL_FONTS.title;
  ctx.fillText(m.title, r.x + pad, r.y + 11);
  ctx.fillStyle = MUTED;
  ctx.font = LABEL_FONTS.detail;
  ctx.fillText(m.detail, r.x + pad, r.y + 25);
  return r;
}
