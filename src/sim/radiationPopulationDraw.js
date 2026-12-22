/**
 * The Nuclide_Population line chart (subatomic-expansion task 15.16; Req
 * 59.1; design Component 31). It plots the most populous nuclides in their
 * element colours. A dash pattern also distinguishes lines of one element.
 * @module sim/radiationPopulationDraw
 */
import { COL, ELEMENTS_ALL, FALLBACK_GREY } from '#data/elementsAll.js';
import { nuclideText } from '#sim/nuclideFormat.js';
import { populationNuclide } from '#sim/nuclidePopulation.js';
import { AXIS, BG, TEXT } from '#sim/radiationHistogramDraw.js';
import { niceTop } from '#sim/radiationHistogramAxes.js';

/** Most lines shown at once, and the chart margins in CSS px. */
export const MAX_SERIES = 8;
export const PLOT = Object.freeze({ left: 30, right: 8, top: 15, bottom: 16 });
const FONT = '10px system-ui, sans-serif';
const DASHES = Object.freeze([[], [6, 3], [2, 3], [8, 3, 2, 3]]);

/** Element display colour, including the free neutron. @param {number} z */
export const populationColour = (z) => z === 0 ? '#67e8f9' : ELEMENTS_ALL[z - 1]?.[COL.COLOR] ?? FALLBACK_GREY; // prettier-ignore

/**
 * @typedef {{ key: string, z: number, n: number, label: string, color: string,
 *   dash: readonly number[], peak: number, latest: number, sum: number }} PopulationSeries
 */
/** The most populous nuclides over `samples`, in deterministic order. */
export function populationSeries(
  /** @type {import('#sim/nuclidePopulation.js').PopulationSample[]} */ samples,
  limit = MAX_SERIES,
) {
  const all = new Map();
  for (const sample of samples)
    for (const [key, count] of sample.counts) {
      const a = all.get(key) ?? { sum: 0, peak: 0, latest: 0 };
      [a.sum, a.peak] = [a.sum + count, Math.max(a.peak, count)];
      all.set(key, a);
    }
  const latest = samples.at(-1)?.counts ?? new Map();
  const sameZ = new Map();
  return [...all]
    .map(([key, a]) => ({ key, ...populationNuclide(key), ...a, latest: latest.get(key) ?? 0 }))
    .sort(
      (a, b) => b.sum - a.sum || b.peak - a.peak || b.latest - a.latest || a.z - b.z || a.n - b.n,
    )
    .slice(0, limit)
    .map((a) => {
      const i = sameZ.get(a.z) ?? 0;
      sameZ.set(a.z, i + 1);
      return {
        ...a,
        label: nuclideText(a.z, a.n),
        color: populationColour(a.z),
        dash: DASHES[i % DASHES.length],
      };
    });
}

/** The frame, count labels and time labels. */
function axes(/** @type {CanvasRenderingContext2D} */ g, p, top) {
  [g.fillStyle, g.strokeStyle, g.lineWidth, g.textAlign] = [TEXT, AXIS, 1, 'right'];
  g.strokeRect(p.x0 + 0.5, p.y0 + 0.5, p.x1 - p.x0 - 1, p.y1 - p.y0);
  for (const n of [0, top / 2, top]) g.fillText(String(n), p.x0 - 3, p.y(n) + 3.5);
  const seconds = Math.max(0, Math.round((p.f1 - p.f0) / 60));
  for (const [f, text, align] of [
    [p.f0, seconds ? `−${seconds} s` : 'start', 'left'],
    [p.f1, 'now', 'right'],
  ]) {
    // prettier-ignore
    const x = p.x(f);
    g.fillRect(Math.round(x), p.y1, 1, 3);
    g.textAlign = align;
    g.fillText(text, x, p.y1 + 13);
  }
}

/** One nuclide's line and points. */
function line(/** @type {CanvasRenderingContext2D} */ g, p, samples, s) {
  [g.strokeStyle, g.fillStyle, g.lineWidth] = [s.color, s.color, 1.75];
  g.setLineDash(s.dash);
  g.beginPath();
  samples.forEach((q, i) => {
    const [x, y] = [p.x(q.frame), p.y(q.counts.get(s.key) ?? 0)];
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  });
  g.stroke();
  g.setLineDash([]);
  for (const q of samples) {
    g.beginPath();
    g.arc(p.x(q.frame), p.y(q.counts.get(s.key) ?? 0), 1.5, 0, 2 * Math.PI);
    g.fill();
  }
}

/**
 * Draw the line chart and return its selected series and scale.
 * @param {CanvasRenderingContext2D} g @param {{ w: number, h: number }} size
 * @param {import('#sim/nuclidePopulation.js').PopulationSample[]} samples
 */
export function drawPopulation(g, size, samples) {
  const series = populationSeries(samples);
  const [x0, x1, y0, y1] = [PLOT.left, size.w - PLOT.right, PLOT.top, size.h - PLOT.bottom];
  const [first, last] = [samples.at(0)?.frame ?? 0, samples.at(-1)?.frame ?? 0];
  const [f0, f1] = first === last ? [first - 1, last + 1] : [first, last];
  const max = Math.max(0, ...series.map((s) => s.peak));
  const top = niceTop(max);
  const p = { x0, x1, y0, y1, f0, f1, x: (f) => x0 + ((f - f0) / (f1 - f0)) * (x1 - x0), y: (n) => y1 - (n / top) * (y1 - y0) }; // prettier-ignore
  g.save();
  [g.font, g.fillStyle] = [FONT, BG];
  g.fillRect(0, 0, size.w, size.h);
  axes(g, p, top);
  for (const s of series) line(g, p, samples, s);
  if (!samples.length) {
    [g.fillStyle, g.textAlign] = [TEXT, 'center'];
    g.fillText('Waiting for a Snapshot', (x0 + x1) / 2, (y0 + y1) / 2 + 3);
  }
  g.restore();
  return { series, max, top, samples: samples.length, from: first, to: last };
}
