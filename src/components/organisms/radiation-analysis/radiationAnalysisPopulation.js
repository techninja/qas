/**
 * The Radiation_Analysis Nuclide_Population mode (subatomic-expansion task
 * 15.16; Req 59.1–59.3; design Component 31, OD37). Its mounted `tick`
 * samples mirrored Snapshot compositions. The session destroys this view
 * whenever the tab hides, disposing the only population buffer (OD26).
 * @module components/organisms/radiation-analysis/radiationAnalysisPopulation
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { createPopulation, disposePopulation, populationWindow, samplePopulation } from '#sim/nuclidePopulation.js'; // prettier-ignore
import { drawPopulation } from '#sim/radiationPopulationDraw.js';
import { paintCanvas } from './radiationAnalysisDetectorDom.js';
import { POPULATION_MARKUP, paintPopulationLegend, paintPopulationMarker } from './radiationAnalysisPopulationDom.js'; // prettier-ignore
import { paintPopulationNote, populationCanvasLabel } from './radiationAnalysisPopulationDom.js'; // prettier-ignore

/** The canvas height in CSS px. */
export const CANVAS_H = 180;

/**
 * Mount the mode only while its tab shows. The returned view exposes its
 * accumulator and display state for browser checks.
 * @param {HTMLElement} el @param {import('./radiationAnalysisModes.js').ModeContext} ctx
 * @returns {import('./radiationAnalysisModes.js').ModeView}
 */
export function mountPopulation(el, ctx) {
  el.innerHTML = POPULATION_MARKUP;
  const placeholder = /** @type {HTMLElement | null} */ (el.parentElement?.querySelector('[data-ra-placeholder]') ?? null); // prettier-ignore
  if (placeholder) placeholder.hidden = true;
  const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (el.querySelector(s));
  const canvas = /** @type {HTMLCanvasElement} */ (q('[data-ra-population-canvas]'));
  const [note, marker, legend] = [q('[data-ra-population-note]'), q('[data-ra-population-marker]'), q('[data-ra-population-legend]')]; // prettier-ignore
  const population = createPopulation();
  /** @type {{ last: import('./radiationAnalysisModes.js').ModeContext, frozen: import('#sim/nuclidePopulation.js').PopulationSample[] | null, drawn: any }} */
  const v = { last: ctx, frozen: null, drawn: null };

  function window(c) {
    const now = Math.max(
      population.lastFrame === -Infinity ? 0 : population.lastFrame,
      SimState.simFrame ?? 0,
    );
    return populationWindow(population, { frames: c.frames, now, since: c.opened });
  }

  function paint(c) {
    const current = window(c);
    const samples = c.frozen ? (v.frozen ??= current) : ((v.frozen = null), current);
    v.drawn = paintCanvas(canvas, Math.round(el.clientWidth), CANVAS_H, (g, size) => drawPopulation(g, size, samples)) ?? v.drawn; // prettier-ignore
    const drawn = v.drawn ?? { series: [], samples: 0 };
    canvas.setAttribute('aria-label', populationCanvasLabel(drawn));
    paintPopulationNote(note, samples, population.shortened);
    paintPopulationMarker(marker);
    paintPopulationLegend(legend, drawn.series);
  }

  return {
    draw(c) {
      v.last = c;
      paint(c);
    },
    tick(snap) {
      // The session invokes this only for the shown mode. Reject an older
      // scene's Snapshot if a newer epoch is already mirrored.
      return !(snap && bridge.lastEpoch > Number(snap.epoch)) && samplePopulation(population, snap);
    },
    destroy() {
      disposePopulation(population);
      el.replaceChildren();
      if (placeholder) placeholder.hidden = false;
    },
    population,
    view: v,
  };
}
