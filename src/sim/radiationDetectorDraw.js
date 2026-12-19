/**
 * The Detector_Plot on a canvas (subatomic-expansion task 13.20; Req 46.1,
 * 46.2, 46.5–46.7; design Component 26 "Detector_Plot"), in CSS px (the
 * caller sets the device-pixel transform), in the Energy_Histogram's
 * background, axis and text colours (radiationHistogramDraw.js):
 * - x: the last 120 s of simulated time at 1×, labelled back from now;
 *   y: counts per second at 1×, linear to a 1-2-5 top (`niceTop`);
 * - the measured rate as a solid step line, one step per 1 s bin;
 * - the Expected_Curve from t₀ + 5 s as a dashed line, sampled every 2 px;
 * - the R₀ window, t₀, the clock-change marks and the legend
 *   (radiationDetectorMarks.js);
 * - while the anchor waits for the free neutrons (task 15.6,
 *   radiationDetectorWait.js), the rate and that wait's line, no t₀ or curve;
 * - with no detector, only the frame and how to place one (Req 46.7).
 * @module sim/radiationDetectorDraw
 */
import { AXIS, BG, TEXT } from '#sim/radiationHistogramDraw.js';
import { niceTop } from '#sim/radiationHistogramAxes.js';
import { BIN_FRAMES, N_BINS, curveRate } from '#sim/radiationDetector.js';
import { CURVE_COLOR, CURVE_DASH, RATE_COLOR, drawAnchor, drawLegend, drawMarks } from '#sim/radiationDetectorMarks.js'; // prettier-ignore

/** The plot's margins, CSS px. */
export const PLOT = Object.freeze({ left: 30, right: 8, top: 15, bottom: 16 });
/** What the plot says with no Geiger_Counter placed (Req 46.7). */
export const NO_DETECTOR_TEXT = 'Place a Geiger counter (Radiation → Geiger) to plot its rate';
const FONT = '10px system-ui, sans-serif';
/** Seconds between the time-axis labels. */
const LABEL_S = 30;

/**
 * @typedef {import('#sim/radiationDetectorMarks.js').Plot} Plot
 * @typedef {CanvasRenderingContext2D} Ctx
 * @typedef {{ placed: boolean, bins: { first: number, counts: Int32Array }, t0: number,
 *   curve: import('#sim/radiationDetector.js').ExpectedCurve | null,
 *   marks: import('#sim/radiationDetector.js').ClockMark[], legend: string,
 *   rate?: string, waiting?: string }} DetectorView  `rate`: the rate's legend, "¹²⁸I counts /s";
 *   `waiting`: the wait's line (task 15.6)
 * @typedef {{ message: string, top: number, max: number, points: number, marks: number,
 *   t0Shown: boolean }} DetectorDrawn
 */

/** The frame, the count labels and the time labels. @param {Ctx} ctx @param {Plot} p @param {number} top */
function drawAxes(ctx, p, top) {
  [ctx.fillStyle, ctx.strokeStyle, ctx.lineWidth, ctx.textAlign] = [TEXT, AXIS, 1, 'right'];
  ctx.strokeRect(p.x0 + 0.5, p.y0 + 0.5, p.x1 - p.x0 - 1, p.y1 - p.y0);
  for (const c of [0, top / 2, top]) ctx.fillText(String(c), p.x0 - 3, p.yOf(c) + 3.5);
  for (let s = 0; s <= N_BINS; s += LABEL_S) {
    const x = p.xOf(p.f1 - s * BIN_FRAMES);
    ctx.fillRect(Math.round(x), p.y1, 1, 3);
    ctx.textAlign = s === 0 ? 'right' : s >= N_BINS ? 'left' : 'center';
    ctx.fillText(s ? `−${s} s` : 'now', x, p.y1 + 13);
  }
}

/** The measured rate as a step line. @param {Ctx} ctx @param {Plot} p @param {Int32Array} counts */
function drawRate(ctx, p, counts) {
  [ctx.strokeStyle, ctx.lineWidth] = [RATE_COLOR, 1.5];
  ctx.beginPath();
  counts.forEach((c, i) => {
    const [a, b] = [p.xOf(p.f0 + i * BIN_FRAMES), p.xOf(p.f0 + (i + 1) * BIN_FRAMES)];
    if (i === 0) ctx.moveTo(a, p.yOf(c));
    else ctx.lineTo(a, p.yOf(c));
    ctx.lineTo(b, p.yOf(c));
  });
  ctx.stroke();
}

/**
 * The curve's samples `[frame, rate]` over frames [f0, f1] on `px` CSS px,
 * every 2 px from t₀ + 5 s; none without a curve.
 * @param {DetectorView['curve']} c @param {number} f0 @param {number} f1 @param {number} px
 */
export function curvePoints(c, f0, f1, px) {
  const from = c ? Math.max(f0, c.from) : Infinity;
  if (!c || from > f1) return [];
  const step = ((f1 - f0) / Math.max(1, px)) * 2;
  const out = [];
  for (let f = from; f < f1 + step; f += step) out.push([Math.min(f, f1), curveRate(c, Math.min(f, f1))]); // prettier-ignore
  return out;
}

/** The curve as a dashed line. @param {Ctx} ctx @param {Plot} p @param {number[][]} pts */
function drawCurve(ctx, p, pts) {
  [ctx.strokeStyle, ctx.lineWidth] = [CURVE_COLOR, 1.5];
  ctx.setLineDash(CURVE_DASH);
  ctx.beginPath();
  pts.forEach(([f, r], i) => (i ? ctx.lineTo(p.xOf(f), p.yOf(r)) : ctx.moveTo(p.xOf(f), p.yOf(r))));
  ctx.stroke();
  ctx.setLineDash([]);
}

/**
 * Draw view `v` on `ctx` over `size` CSS px; returns what it drew.
 * @param {Ctx} ctx @param {{ w: number, h: number }} size @param {DetectorView} v
 * @returns {DetectorDrawn}
 */
export function drawDetector(ctx, size, v) {
  const [x0, x1, y0, y1] = [PLOT.left, size.w - PLOT.right, PLOT.top, size.h - PLOT.bottom];
  const [f0, f1] = [v.bins.first * BIN_FRAMES, (v.bins.first + N_BINS) * BIN_FRAMES];
  const pts = v.placed ? curvePoints(v.curve, f0, f1, x1 - x0) : [];
  const max = Math.max(0, ...v.bins.counts, ...pts.map((q) => q[1]));
  const top = niceTop(max);
  /** @type {Plot} */
  const p = { x0, x1, y0, y1, f0, f1, xOf: (f) => x0 + ((f - f0) / (f1 - f0)) * (x1 - x0), yOf: (c) => y1 - (Math.min(c, top) / top) * (y1 - y0) }; // prettier-ignore
  ctx.save();
  [ctx.font, ctx.fillStyle] = [FONT, BG];
  ctx.fillRect(0, 0, size.w, size.h);
  if (!v.placed) {
    [ctx.strokeStyle, ctx.fillStyle, ctx.textAlign] = [AXIS, TEXT, 'center'];
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0);
    const fits = ctx.measureText(NO_DETECTOR_TEXT).width <= x1 - x0 - 8;
    const lines = fits ? [NO_DETECTOR_TEXT] : NO_DETECTOR_TEXT.split(/ (?=\()/); // two lines before "(Radiation"
    lines.forEach((t, i) => ctx.fillText(t, (x0 + x1) / 2, (y0 + y1) / 2 + 3 + (i - (lines.length - 1) / 2) * 13, x1 - x0 - 8)); // prettier-ignore
    ctx.restore();
    return { message: NO_DETECTOR_TEXT, top: 0, max: 0, points: 0, marks: 0, t0Shown: false };
  }
  drawAxes(ctx, p, top);
  const t0Shown = !v.waiting && drawAnchor(ctx, p, v.t0);
  const marks = drawMarks(ctx, p, v.marks);
  drawRate(ctx, p, v.bins.counts);
  drawCurve(ctx, p, pts);
  if (v.waiting) drawWaiting(ctx, p, v.waiting);
  drawLegend(ctx, p, v.legend, v.rate);
  ctx.restore();
  return { message: v.waiting ?? '', top, max, points: pts.length, marks, t0Shown };
}

/** The wait's line across the plot's middle, on the background. @param {Ctx} ctx @param {Plot} p @param {string} text */
function drawWaiting(ctx, p, text) {
  const [x, y, max] = [(p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, p.x1 - p.x0 - 8];
  const w = Math.min(max, ctx.measureText(text).width) + 8;
  [ctx.fillStyle, ctx.textAlign] = [BG, 'center'];
  ctx.fillRect(x - w / 2, y - 9, w, 16);
  ctx.fillStyle = TEXT;
  ctx.fillText(text, x, y + 3, max);
}
