/**
 * The Detector_Plot's marks on the canvas (subatomic-expansion task 13.20;
 * Req 46.2, 46.3, 46.5, 46.6; design Component 26 "Detector_Plot"), for
 * radiationDetectorDraw.js, in CSS px:
 * - the R₀ window shaded from t₀ for 5 s, and t₀ as a dashed grey line;
 * - each Decay_Clock change in the window as an amber triangle on the time
 *   axis with its new factor (Req 46.5);
 * - the legend row: the rate's solid Radiation-yellow sample, the curve's
 *   dashed light one with its name, and the amber "≈" (Req 46.6: the
 *   counter is ideal and the clock illustrative). The rate and the curve
 *   differ in pattern as well as colour (WCAG 1.4.1).
 * @module sim/radiationDetectorMarks
 */
import { MARK, MARK_COLOR } from '#sim/radiationHistogramDraw.js';
import { factorText } from '#sim/decaySpeed.js';
import { ANCHOR_BINS, BIN_FRAMES } from '#sim/radiationDetector.js';

/** The rate, curve and anchor colours, and the curve's dash. */
export const [RATE_COLOR, CURVE_COLOR, ANCHOR_COLOR] = ['rgb(250 204 21)', '#e2e8f0', 'rgb(148 163 184)']; // prettier-ignore
export const CURVE_DASH = Object.freeze([5, 3]);

/**
 * @typedef {{ x0: number, x1: number, y0: number, y1: number, f0: number, f1: number,
 *   xOf: (f: number) => number, yOf: (c: number) => number }} Plot  f0, f1: the frames shown
 * @typedef {CanvasRenderingContext2D} Ctx
 */

/** The R₀ window and the t₀ line; false when neither is in the plot. @param {Ctx} ctx @param {Plot} p @param {number} t0 */
export function drawAnchor(ctx, p, t0) {
  const end = t0 + ANCHOR_BINS * BIN_FRAMES;
  if (t0 > p.f1 || end < p.f0) return false;
  const [a, b] = [Math.max(p.f0, t0), Math.min(p.f1, end)];
  ctx.fillStyle = 'rgb(148 163 184 / 14%)';
  ctx.fillRect(p.xOf(a), p.y0, p.xOf(b) - p.xOf(a), p.y1 - p.y0);
  if (t0 < p.f0) return true;
  const x = Math.round(p.xOf(t0)) + 0.5;
  [ctx.strokeStyle, ctx.lineWidth] = [ANCHOR_COLOR, 1];
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(x, p.y0);
  ctx.lineTo(x, p.y1);
  ctx.stroke();
  ctx.setLineDash([]);
  [ctx.fillStyle, ctx.textAlign] = [ANCHOR_COLOR, 'left'];
  ctx.fillText('t₀', x + 2, p.y0 + 10);
  return true;
}

/**
 * Each clock change in the window: a triangle on the axis and its factor.
 * @param {Ctx} ctx @param {Plot} p @param {import('#sim/radiationDetector.js').ClockMark[]} marks
 * @returns {number} the marks drawn
 */
export function drawMarks(ctx, p, marks) {
  const shown = marks.filter((m) => m.frame >= p.f0 && m.frame <= p.f1);
  [ctx.fillStyle, ctx.textAlign] = [MARK_COLOR, 'center'];
  for (const m of shown) {
    const x = p.xOf(m.frame);
    ctx.beginPath();
    [[x - 4, p.y1 + 4], [x + 4, p.y1 + 4], [x, p.y1 - 2]].forEach(([u, w]) => ctx.lineTo(u, w)); // prettier-ignore
    ctx.fill();
    ctx.fillText(factorText(m.factor), Math.min(Math.max(x, 24), p.x1 - 24), p.y0 + 22);
  }
  return shown.length;
}

/** The legend over the plot: the rate's `rate` (what it counts), the curve's `legend` ('' for none), and the "≈". */
export function drawLegend(
  /** @type {Ctx} */ ctx,
  /** @type {Plot} */ p,
  /** @type {string} */ legend,
  rate = 'counts /s',
) {
  const items = [[RATE_COLOR, [], rate], [CURVE_COLOR, CURVE_DASH, legend]].filter((it) => it[2]); // prettier-ignore
  let x = p.x0;
  ctx.textAlign = 'left';
  for (const [color, dash, text] of /** @type {[string, number[], string][]} */ (items)) {
    [ctx.strokeStyle, ctx.lineWidth, ctx.fillStyle] = [color, 1.5, color];
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x, 7.5);
    ctx.lineTo(x + 14, 7.5);
    ctx.stroke();
    ctx.fillText(text, x + 18, 11);
    x += 18 + ctx.measureText(text).width + 6;
  }
  ctx.setLineDash([]);
  ctx.fillStyle = MARK_COLOR;
  ctx.fillText(MARK, x - 4, 11);
}
