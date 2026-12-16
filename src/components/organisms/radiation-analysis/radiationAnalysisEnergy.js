/**
 * The Radiation_Analysis Energy mode: the Energy_Histogram (subatomic-expansion
 * task 13.18; Req 45.1–45.7; design Component 26 "Energy_Histogram").
 * `mountEnergy(el, ctx)` is the mode's `mount` (radiationAnalysisModes.js).
 *
 * - Each draw syncs the histogram (radiationHistogram.js) to the store's
 *   birth ring over the panel's Analysis_Window, unless Freeze is on, and
 *   paints it (radiationHistogramDraw.js). `now` is the newest Snapshot's
 *   frame of the store's epoch, so a pause holds the counts and the window.
 *   A store of an epoch older than the mirrored one is a scene that changed
 *   before its first delivery: no data.
 * - `tick`, on each Snapshot, is true when the window would change, so the
 *   window slides even when no delivery comes.
 * - The kind toggles (Req 45.5) and the Linear / Log count axis repaint
 *   without a sync, so they work while frozen. The note and the list of
 *   lines and endpoint ticks under the canvas: radiationAnalysisEnergyDom.js.
 * @module components/organisms/radiation-analysis/radiationAnalysisEnergy
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { createHistogram, histogramStale, syncHistogram } from '#sim/radiationHistogram.js';
import { histogramLines, illustrativeKinds } from '#sim/radiationHistogramLines.js';
import { drawHistogram } from '#sim/radiationHistogramDraw.js';
import { decadeText } from '#sim/radiationHistogramAxes.js';
import { KIND_STYLES } from '#sim/radiationHistogramKinds.js';
import { ENERGY_MARKUP, kindCounts, paintList, paintNote } from './radiationAnalysisEnergyDom.js';

/** The canvas height, CSS px. */
export const CANVAS_H = 180;

/** @typedef {import('./radiationAnalysisModes.js').ModeContext} ModeContext */
/** The store a view reads: null when the mirrored scene is newer. @param {ModeContext} c */
const storeOf = (c) => (c.store && !(bridge.lastEpoch > c.store.epoch) ? c.store : null);
/** The histogram window of `c`. @param {ModeContext} c */
function windowOf(c) {
  const s = storeOf(c);
  const now = !s ? 0 : bridge.lastEpoch === s.epoch ? Math.max(s.frame, SimState.simFrame ?? 0) : s.frame; // prettier-ignore
  return { frames: c.frames, since: c.opened, now, frozen: c.frozen };
}

/**
 * Mount the Energy_Histogram in `el`; the view also carries its `histogram`
 * and its display state `view` (tests, live checks).
 * @param {HTMLElement} el @param {ModeContext} ctx
 * @returns {import('./radiationAnalysisModes.js').ModeView}
 */
export function mountEnergy(el, ctx) {
  el.innerHTML = ENERGY_MARKUP;
  const placeholder = /** @type {HTMLElement | null} */ (el.parentElement?.querySelector('[data-ra-placeholder]') ?? null); // prettier-ignore
  if (placeholder) placeholder.hidden = true;
  const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (el.querySelector(s));
  const [canvas, note, list] = [q('[data-ra-energy-canvas]'), q('[data-ra-energy-note]'), q('[data-ra-lines]')]; // prettier-ignore
  const h = createHistogram();
  const n = KIND_STYLES.length;
  /** @type {{ shown: boolean[], log: boolean, lines: any[], ticks: any[], illus: boolean[], last: ModeContext, drawn: any }} */
  const v = { shown: Array(n).fill(true), log: false, lines: [], ticks: [], illus: Array(n).fill(false), last: ctx, drawn: null }; // prettier-ignore

  function paint() {
    const w = Math.round(el.clientWidth);
    if (w > 0) {
      const dpr = globalThis.devicePixelRatio || 1;
      [canvas.width, canvas.height] = [Math.round(w * dpr), Math.round(CANVAS_H * dpr)];
      const g = /** @type {CanvasRenderingContext2D} */ (/** @type {HTMLCanvasElement} */ (canvas).getContext('2d')); // prettier-ignore
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      v.drawn = drawHistogram(g, { w, h: CANVAS_H }, h, v);
    }
    const [d0, d1] = v.drawn?.decades ?? [0, 4];
    const kinds = kindCounts(h).join(', ');
    canvas.setAttribute('aria-label', `Energy histogram from ${decadeText(d0)} to ${decadeText(d1)}, ${v.log ? 'logarithmic' : 'linear'} counts${kinds ? `: ${kinds}` : ''}`); // prettier-ignore
    paintNote(note, h, v);
    paintList(list, v);
    for (const b of el.querySelectorAll('[data-ra-kind]')) b.setAttribute('aria-pressed', String(v.shown[Number(/** @type {HTMLElement} */ (b).dataset.raKind)])); // prettier-ignore
    for (const b of el.querySelectorAll('[data-ra-axis]')) b.setAttribute('aria-pressed', String((/** @type {HTMLElement} */ (b).dataset.raAxis === 'log') === v.log)); // prettier-ignore
  }

  el.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest?.('button')); // prettier-ignore
    const k = Number(b?.dataset.raKind ?? NaN);
    if (k >= 0) v.shown[k] = !v.shown[k];
    else if (b?.dataset.raAxis) v.log = b.dataset.raAxis === 'log';
    else return;
    paint();
  });

  return {
    draw(c) {
      v.last = c;
      const s = storeOf(c);
      if (syncHistogram(h, s, windowOf(c))) {
        Object.assign(v, histogramLines(h, s?.parents ?? []));
        v.illus = illustrativeKinds(h, s?.parents ?? []);
      }
      paint();
    },
    tick: () => histogramStale(h, storeOf(v.last), windowOf(v.last)),
    destroy() {
      el.replaceChildren();
      if (placeholder) placeholder.hidden = false;
    },
    histogram: h,
    view: v,
  };
}
