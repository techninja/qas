/**
 * Markup, legend and Illustrative_Marker for the Nuclide_Population mode
 * (subatomic-expansion task 15.16; Req 59.1, 59.3; design Component 31).
 * The sampled counts are exact. The Cross_Section_Scale and an accelerated
 * Decay_Clock shape how quickly they change, so those quantities are marked.
 * @module components/organisms/radiation-analysis/radiationAnalysisPopulationDom
 */
import SimState from '#store/SimState.js';
import { getExperiment } from '#data/experimentCatalog.js';
import { speedView } from '#sim/decaySpeedState.js';
import { scaleText } from '#sim/inspectorCompCapture.js';

/** The mode's content. */
export const POPULATION_MARKUP =
  '<div class="ra-population"><canvas class="ra-population-canvas" role="img" data-ra-population-canvas></canvas>' +
  '<p class="ra-energy-note" data-ra-population-note role="status"></p>' +
  '<p class="ra-energy-note" data-ra-population-marker></p>' +
  '<ul class="ra-population-legend" data-ra-population-legend aria-label="Nuclides shown"></ul></div>';

/** Why the mode marks its rate-shaping quantities as illustrative. */
export const POPULATION_WHY =
  'Illustrative rates: the Cross_Section_Scale multiplies measured capture cross sections so captures happen in this small box, and an accelerated Decay_Clock shortens shown decay times. The population count at each sampled Snapshot is exact.';

/** The rate-shaping quantities for the loaded scene. */
export function populationMarker() {
  const exp = getExperiment(String(SimState.activeExperiment ?? ''));
  const xs = Number(exp?.crossSection?.scale ?? 1);
  const speed = speedView();
  const parts = [];
  if (xs !== 1 && xs >= 0 && Number.isFinite(xs)) parts.push(`cross sections ×${scaleText(xs)}`);
  if (speed.mode === 'auto') parts.push(`decay clock Auto${speed.factor && speed.factor !== 1 ? ` (now ×${scaleText(speed.factor)})` : ''}`); // prettier-ignore
  else if (speed.factor !== null && speed.factor !== 1) parts.push(`decay clock ×${scaleText(speed.factor)}`); // prettier-ignore
  return parts.length ? { text: parts.join(' · '), why: exp?.marker?.why ?? POPULATION_WHY } : null;
}

/** Paint the note under the chart. */
export function paintPopulationNote(el, samples, shortened) {
  const last = samples.at(-1);
  if (!last) return void (el.textContent = 'Waiting for the first sampled Snapshot.');
  const kinds = last.counts.size;
  const kept = shortened ? '; the bounded history keeps the newest samples' : '';
  el.textContent = `${last.total} atom${last.total === 1 ? '' : 's'} in ${kinds} nuclide${kinds === 1 ? '' : 's'}; ${samples.length} sample${samples.length === 1 ? '' : 's'} shown${kept}.`;
}

/** Paint the Cross_Section_Scale / Decay_Clock marker. */
export function paintPopulationMarker(el) {
  const m = populationMarker();
  if (!m) return void el.replaceChildren();
  const tag = Object.assign(document.createElement('span'), { className: 'illustrative-tag', textContent: 'illustrative', title: m.why }); // prettier-ignore
  tag.setAttribute('role', 'note');
  tag.setAttribute('aria-label', `illustrative: ${m.why}`);
  el.replaceChildren(`${m.text} · `, tag);
}

/** Paint the lines in the chart's selected order. */
export function paintPopulationLegend(el, series) {
  el.replaceChildren(
    ...series.map((s) => {
      const li = Object.assign(document.createElement('li'), { textContent: `${s.label} · now ${s.latest} · peak ${s.peak}` }); // prettier-ignore
      li.style.setProperty('--ra-c', s.color);
      li.style.setProperty('--ra-dash', s.dash.length ? 'dashed' : 'solid');
      return li;
    }),
  );
}

/** Accessible chart text from the newest sample and selected series. */
export function populationCanvasLabel(drawn) {
  if (!drawn.samples) return 'Nuclide population chart, waiting for a Snapshot';
  const lines = drawn.series.map((s) => `${s.label} ${s.latest}`).join(', ');
  return `Nuclide population over ${drawn.samples} samples${lines ? `: ${lines}` : ''}`;
}
