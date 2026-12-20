/**
 * Radiation_Analysis Spectrum mode (subatomic-expansion task 5.10; Req
 * 14.5, 48.1–48.4). It reads photon births and PR_ABSORBED rays from the
 * Radiation_Store. Both series use the Energy_Histogram accumulator and its
 * Analysis_Window, with λ = hc/E from particlePalette.js. Work runs only
 * while this mode is shown because the session alone calls draw/tick.
 * @module components/organisms/radiation-analysis/radiationAnalysisSpectrum
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import {
  createHistogram,
  histogramStale,
  syncHistogram,
} from '#sim/radiationHistogram.js';
import { drawSpectrum } from '#sim/radiationSpectrumDraw.js';
import { photonCount } from '#sim/radiationSpectrum.js';
import {
  recordInRegion,
  setSpectrometerRegion,
  spectrometerRegion,
  spectrumScopeKey,
} from '#sim/spectrometerRegion.js';
import {
  SPECTRUM_MARKUP,
  paintSpectrumNote,
} from './radiationAnalysisSpectrumDom.js';

export const SPECTRUM_CANVAS_H = 180;
/** @typedef {import('./radiationAnalysisModes.js').ModeContext} ModeContext */
const storeOf = (c) =>
  c.store && !(bridge.lastEpoch > c.store.epoch) ? c.store : null;

/** The shared histogram window plus this tool's scene/region predicate. */
function spectrumWindow(c, region) {
  const s = storeOf(c);
  const now = !s ? 0 : bridge.lastEpoch === s.epoch ? Math.max(s.frame, SimState.simFrame ?? 0) : s.frame; // prettier-ignore
  return {
    frames: c.frames,
    since: c.opened,
    now,
    frozen: c.frozen,
    scope: spectrumScopeKey(region),
    accept: (ring, o) => recordInRegion(region, ring, o),
  };
}

/** Mount Spectrum mode. @returns {import('./radiationAnalysisModes.js').ModeView} */
export function mountSpectrum(el, ctx) {
  el.innerHTML = SPECTRUM_MARKUP;
  const placeholder = /** @type {HTMLElement | null} */ (el.parentElement?.querySelector('[data-ra-placeholder]') ?? null); // prettier-ignore
  if (placeholder) placeholder.hidden = true;
  const q = (s) => /** @type {HTMLElement} */ (el.querySelector(s));
  const [canvas, note] = [
    q('[data-ra-spectrum-canvas]'),
    q('[data-ra-spectrum-note]'),
  ];
  const [emitted, absorbed] = [createHistogram(), createHistogram()];
  const view = {
    log: false,
    last: ctx,
    region: spectrometerRegion(),
    drawn: { emitted: 0, absorbed: 0 },
  };

  function paint() {
    const w = Math.round(el.clientWidth);
    if (w > 0) {
      const dpr = globalThis.devicePixelRatio || 1;
      [canvas.width, canvas.height] = [
        Math.round(w * dpr),
        Math.round(SPECTRUM_CANVAS_H * dpr),
      ];
      const g = /** @type {HTMLCanvasElement} */ (canvas).getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      view.drawn = drawSpectrum(
        g,
        { w, h: SPECTRUM_CANVAS_H },
        emitted,
        absorbed,
        view.log,
      );
    }
    canvas.setAttribute('aria-label', `Photon spectrum for the ${view.region ? 'selected region' : 'whole scene'}: ${photonCount(emitted)} emitted, ${photonCount(absorbed)} absorbed; ${view.log ? 'logarithmic' : 'linear'} intensity`); // prettier-ignore
    paintSpectrumNote(note, view.drawn, view.region);
    for (const b of el.querySelectorAll('[data-ra-spectrum-axis]')) b.setAttribute('aria-pressed', String((/** @type {HTMLElement} */ (b).dataset.raSpectrumAxis === 'log') === view.log)); // prettier-ignore
  }

  el.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement | null} */ (
      /** @type {HTMLElement} */ (e.target).closest?.('button')
    );
    if (b?.dataset.raSpectrumAxis)
      view.log = b.dataset.raSpectrumAxis === 'log';
    else if (b?.hasAttribute('data-ra-spectrum-scene'))
      view.region = setSpectrometerRegion(null);
    else return;
    draw(view.last);
  });
  function draw(c) {
    view.last = c;
    view.region = spectrometerRegion();
    const s = storeOf(c);
    const w = spectrumWindow(c, view.region);
    syncHistogram(emitted, s, w);
    syncHistogram(absorbed, s?.absorbed ?? null, w);
    paint();
  }
  return {
    draw,
    tick: () => {
      const s = storeOf(view.last);
      const w = spectrumWindow(view.last, spectrometerRegion());
      return (
        histogramStale(emitted, s, w) ||
        histogramStale(absorbed, s?.absorbed ?? null, w)
      );
    },
    destroy() {
      el.replaceChildren();
      if (placeholder) placeholder.hidden = false;
    },
    emitted,
    absorbed,
    view,
  };
}
