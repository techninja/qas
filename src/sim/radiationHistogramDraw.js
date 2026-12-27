/**
 * The Energy_Histogram on a canvas (subatomic-expansion task 13.18; Req
 * 45.5–45.7; design Component 26 "Draw", "Labels", "Illustrative"), in CSS
 * px (the caller sets the device-pixel transform):
 * - x: log energy over the fitted decades (radiationHistogramAxes.js);
 *   y: the linear or log count axis;
 * - one step line per shown kind in its colour and pattern
 *   (radiationHistogramKinds.js), photons first as a double line (a wide
 *   gold stroke with the background down its middle);
 * - each β endpoint tick as a dashed vertical line in its kind's colour;
 * - the labels above the plot in rows (`labelRows`), each over its
 *   energy with a faint leader; one that fits no row is left out (the panel
 *   lists all), and an illustrative one ends in the amber "≈" (Req 45.7).
 * @module sim/radiationHistogramDraw
 */
import { BINS_PER_DECADE } from '#sim/radiationHistogram.js';
import { LOG_LO, countScale, decadeRange, decadeText, labelRows, mergeFactor, steps } from '#sim/radiationHistogramAxes.js'; // prettier-ignore
import { KIND_STYLES, SHOW_ORDER } from '#sim/radiationHistogramKinds.js';

/** The plot's margins and label row height, CSS px. */
export const PLOT = Object.freeze({ left: 30, right: 8, top: 3, bottom: 16, row: 12 });
/** The background, the axis and text colours, the marker and its colour. */
export const [BG, AXIS, TEXT] = ['#0b1220', 'rgb(71 85 105)', 'rgb(148 163 184)'];
export const [MARK, MARK_COLOR] = ['≈', '#fbbf24'];
const FONT = '10px system-ui, sans-serif';

/**
 * @typedef {{ shown: boolean[], log: boolean,
 *   lines: import('#sim/radiationHistogramLines.js').HistogramLine[],
 *   ticks: import('#sim/radiationHistogramLines.js').EndpointTick[] }} HistogramView
 * @typedef {{ decades: [number, number], merge: number, top: number, max: number,
 *   labels: string[], hidden: number, ticks: number }} HistogramDrawn
 * @typedef {{ x0: number, x1: number, y0: number, y1: number, d0: number, d1: number,
 *   xOf: (keV: number) => number, yOf: (c: number) => number }} Plot
 * @typedef {CanvasRenderingContext2D} Ctx
 */

/** The frame, the count labels and the decades. @param {Ctx} ctx @param {Plot} p */
function drawAxes(ctx, p, /** @type {number[]} */ counts, /** @type {number} */ w) {
  [ctx.fillStyle, ctx.strokeStyle, ctx.lineWidth, ctx.textAlign] = [TEXT, AXIS, 1, 'right'];
  ctx.strokeRect(p.x0 + 0.5, p.y0 + 0.5, p.x1 - p.x0 - 1, p.y1 - p.y0);
  for (const c of counts) ctx.fillText(String(c), p.x0 - 3, p.yOf(c) + 3.5);
  ctx.textAlign = 'center';
  const every = (p.x1 - p.x0) / (p.d1 - p.d0) < 44 ? 2 : 1;
  for (let d = p.d0; d <= p.d1; d++) {
    const x = p.xOf(10 ** d);
    ctx.fillRect(Math.round(x), p.y1, 1, 3);
    if ((d - p.d0) % every === 0) ctx.fillText(decadeText(d), Math.min(Math.max(x, 18), w - 20), p.y1 + 13); // prettier-ignore
  }
}

/**
 * The step line of each series, photons (doubled) first.
 * @param {Ctx} ctx @param {Plot} p @param {{ k: number, s: Float64Array }[]} series
 * @param {(i: number) => number} xStep  the left edge of step `i`
 */
function drawSeries(ctx, p, series, xStep) {
  const doubled = (/** @type {{ k: number }} */ a) => Number(KIND_STYLES[a.k].double);
  for (const { k, s } of [...series].sort((a, b) => doubled(b) - doubled(a))) {
    const [first, last] = [s.findIndex((c) => c > 0), s.findLastIndex((c) => c > 0)];
    if (first < 0) continue;
    ctx.beginPath();
    ctx.moveTo(xStep(first), p.y1);
    for (let i = first; i <= last; i++) [xStep(i), xStep(i + 1)].forEach((x) => ctx.lineTo(x, p.yOf(s[i]))); // prettier-ignore
    ctx.lineTo(xStep(last + 1), p.y1);
    const st = KIND_STYLES[k];
    ctx.setLineDash(st.dash);
    [ctx.strokeStyle, ctx.lineWidth] = [st.color, st.double ? 3.5 : 1.5];
    ctx.stroke();
    if (!st.double) continue;
    [ctx.strokeStyle, ctx.lineWidth] = [BG, 1.2];
    ctx.stroke();
  }
}

/** The endpoint ticks, dashed. @param {Ctx} ctx @param {Plot} p @param {{ kind: number, keV: number }[]} ticks */
function drawTicks(ctx, p, ticks) {
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1;
  for (const t of ticks) {
    const x = Math.round(p.xOf(t.keV)) + 0.5;
    ctx.strokeStyle = KIND_STYLES[t.kind].color;
    ctx.beginPath();
    ctx.moveTo(x, p.y1);
    ctx.lineTo(x, p.y0);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

/** The placed labels and their leaders. @param {Ctx} ctx @param {Plot} p @param {any[]} placed */
function drawLabels(ctx, p, placed) {
  const top = (/** @type {number} */ row) => PLOT.top + row * PLOT.row;
  ctx.globalAlpha = 0.45; // the leaders, behind the labels
  for (const { l, x, row } of placed) {
    ctx.fillStyle = KIND_STYLES[l.kind].color;
    ctx.fillRect(Math.round(x), top(row) + 11, 1, p.y0 - top(row) - 11);
  }
  [ctx.globalAlpha, ctx.textAlign] = [1, 'left'];
  for (const { l, w, left, row } of placed) {
    ctx.fillStyle = BG;
    ctx.fillRect(left - 1, top(row), w + 2, 12);
    ctx.fillStyle = KIND_STYLES[l.kind].color;
    ctx.fillText(l.text, left, top(row) + 9);
    if (!l.illustrative) continue;
    ctx.fillStyle = MARK_COLOR;
    ctx.fillText(MARK, left + ctx.measureText(`${l.text} `).width, top(row) + 9);
  }
}

/**
 * Draw histogram `h` as `v` on `ctx` over `size` CSS px. Returns what it drew.
 * @param {Ctx} ctx @param {{ w: number, h: number }} size
 * @param {import('#sim/radiationHistogram.js').Histogram} h @param {HistogramView} v
 * @returns {HistogramDrawn}
 */
export function drawHistogram(ctx, size, h, v) {
  const [lines, ticks] = [v.lines.filter((l) => v.shown[l.kind]), v.ticks.filter((t) => v.shown[t.kind])]; // prettier-ignore
  const [d0, d1] = decadeRange(h, v.shown, ticks);
  const [x0, x1] = [PLOT.left, size.w - PLOT.right];
  const xOf = (/** @type {number} */ keV) => x0 + ((Math.log10(keV) - d0) / (d1 - d0)) * (x1 - x0);
  ctx.save();
  [ctx.font, ctx.fillStyle] = [FONT, BG];
  ctx.fillRect(0, 0, size.w, size.h);
  const items = [...lines, ...ticks].sort((a, b) => a.keV - b.keV).map((l) => ({ l, text: l.text + (l.illustrative ? ` ${MARK}` : ''), x: xOf(l.keV) })); // prettier-ignore
  const rows = labelRows(items.map((it) => ({ x: it.x, w: ctx.measureText(it.text).width })), size.w); // prettier-ignore
  const placed = items.map((it, i) => ({ ...it, w: ctx.measureText(it.text).width, ...rows[i] })).filter((it) => it.row >= 0); // prettier-ignore
  const [y0, y1] = [PLOT.top + Math.max(0, ...rows.map((r) => r.row + 1)) * PLOT.row + 2, size.h - PLOT.bottom]; // prettier-ignore
  const [b0, nb] = [(d0 - LOG_LO) * BINS_PER_DECADE, (d1 - d0) * BINS_PER_DECADE];
  const m = mergeFactor(nb, x1 - x0);
  const series = SHOW_ORDER.filter((k) => v.shown[k]).map((k) => ({ k, s: steps(h, k, b0, nb, m) })); // prettier-ignore
  const max = Math.max(0, ...series.map(({ s }) => Math.max(...s)));
  const scale = countScale(max, v.log);
  /** @type {Plot} */
  const p = { x0, x1, y0, y1, d0, d1, xOf, yOf: (c) => y1 - scale.y(c) * (y1 - y0) };
  drawAxes(ctx, p, scale.ticks, size.w);
  drawSeries(ctx, p, series, (i) => x0 + ((i * m) / nb) * (x1 - x0));
  drawTicks(ctx, p, ticks);
  drawLabels(ctx, p, placed);
  ctx.restore();
  const labels = placed.map((it) => it.text);
  return { decades: [d0, d1], merge: m, top: scale.top, max, labels, hidden: items.length - labels.length, ticks: ticks.length }; // prettier-ignore
}
