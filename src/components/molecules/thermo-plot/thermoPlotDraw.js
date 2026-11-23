/**
 * Sampling and canvas drawing for the thermo-plot molecule (Req 14.7).
 * Pure helpers so the component stays a thin lifecycle shell; allocation-free
 * per frame (series are copied into preallocated Float64Arrays).
 * Sampling lives in `thermoPlotSample.js` (re-exported here).
 * @module components/molecules/thermo-plot/thermoPlotDraw
 */
import { seriesRange } from './thermoPlotSample.js';
export { createPlotState, sampleObs, seriesRange } from './thermoPlotSample.js';

/** @typedef {import('./thermoPlotSample.js').PlotState} PlotState */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Float64Array} arr
 * @param {number} n Valid sample count.
 * @param {number} cap Buffer capacity (sets the x scale so the series scrolls in from the right).
 * @param {{x: number, y: number, w: number, h: number}} box Plot area in CSS px.
 * @param {[number, number]} range
 */
function drawSeries(ctx, arr, n, cap, box, [lo, hi]) {
  if (n < 1) return;
  const dx = cap > 1 ? box.w / (cap - 1) : 0;
  const x0 = box.x + box.w - (n - 1) * dx;
  const k = box.h / (hi - lo);
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = x0 + i * dx;
    const y = box.y + box.h - (arr[i] - lo) * k;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

/** @param {number} v */
const fmt = (v) => (Math.abs(v) >= 1000 ? v.toFixed(0) : v.toPrecision(4));

/**
 * Size the backing store to CSS size × devicePixelRatio and draw both series,
 * each scaled to its own y-range: T on the left axis, E_tot on the right.
 * @param {HTMLCanvasElement} canvas
 * @param {PlotState} s
 * @param {{t: string, e: string, text: string, grid: string}} colors
 * @param {number} [dpr=1]
 * @returns {boolean} False when the canvas has zero size (nothing drawn; stays dirty).
 */
export function drawPlot(canvas, s, colors, dpr = 1) {
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (cssW < 1 || cssH < 1) return false;
  const ratio = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  const bw = Math.round(cssW * ratio);
  const bh = Math.round(cssH * ratio);
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const pad = 14;
  const box = { x: 4, y: pad, w: cssW - 8, h: cssH - 2 * pad };
  if (box.w < 1 || box.h < 1) return false;
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);

  const n = s.t.length;
  s.t.toArray(s.outT);
  s.e.toArray(s.outE);
  const rT = seriesRange(s.outT, n);
  const rE = seriesRange(s.outE, n);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = colors.t;
  drawSeries(ctx, s.outT, n, s.t.capacity, box, rT);
  ctx.strokeStyle = colors.e;
  drawSeries(ctx, s.outE, n, s.e.capacity, box, rE);

  ctx.font = '10px sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = colors.t;
  ctx.fillText(n ? `T ${fmt(rT[1])} K` : 'T (K)', box.x, pad - 3);
  if (n) ctx.fillText(fmt(rT[0]), box.x, cssH - 3);
  ctx.textAlign = 'right';
  ctx.fillStyle = colors.e;
  ctx.fillText(n ? `E_tot ${fmt(rE[1])} kJ` : 'E_tot (kJ)', box.x + box.w, pad - 3);
  if (n) ctx.fillText(fmt(rE[0]), box.x + box.w, cssH - 3);
  s.dirty = false;
  return true;
}
