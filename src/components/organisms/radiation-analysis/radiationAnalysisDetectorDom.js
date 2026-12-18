/**
 * The Detector mode's markup and text (subatomic-expansion task 13.20; Req
 * 46.3, 46.4, 46.6, 46.7; design Component 26 "Detector_Plot"), for
 * radiationAnalysisDetector.js:
 * - `DETECTOR_MARKUP`: the canvas first (right under the panel's header),
 *   the note, the curve's label, the Re-anchor button and the nuclide
 *   picker, a native select of at least 44 px;
 * - `paintCanvas` and `canvasLabel`: the canvas at the device pixel ratio
 *   and its accessible name;
 * - `noteText`: the counts in the window and when and why t₀ was set, or
 *   how to place a detector;
 * - `paintLabel`: the curve's label with its Illustrative_Marker;
 * - `paintPicker`: "Most decays" and one option per nuclide.
 * @module components/organisms/radiation-analysis/radiationAnalysisDetectorDom
 */
import { nuclideText } from '#sim/nuclideFormat.js';
import { BIN_FRAMES } from '#sim/radiationDetector.js';
import { NO_DETECTOR_TEXT } from '#sim/radiationDetectorDraw.js';

/** The mode's content. */
export const DETECTOR_MARKUP =
  '<div class="ra-detector"><canvas class="ra-detector-canvas" role="img" data-ra-detector-canvas></canvas>' +
  '<p class="ra-energy-note" data-ra-detector-note role="status"></p>' +
  '<p class="ra-energy-note" data-ra-curve-label></p>' +
  '<div class="ra-row"><button type="button" class="ra-btn" data-ra-reanchor aria-label="Re-anchor the expected curve now">Re-anchor</button>' +
  '<label class="ra-energy-note">Curve <select class="ra-btn" data-ra-nuclide aria-label="Nuclide of the expected curve"></select></label></div></div>'; // prettier-ignore

/** Why t₀ was set, by `Detector.why`. */
export const WHY = Object.freeze({
  open: 'the plot opened',
  source: 'the last source stopped',
  beam: 'the scene beam stopped',
  clock: 'the decay clock changed',
  load: 'the scene loaded',
  press: 'Re-anchor',
  detector: 'the detector was placed',
});

/**
 * The note: the counts in the window, and t₀'s age and reason.
 * @param {{ placed: boolean, total: number, ago: number, why: string }} v  `ago`: s from t₀ to the plot's end, negative while t₀ is ahead
 */
export function noteText(v) {
  if (!v.placed) return `${NO_DETECTOR_TEXT}.`;
  const s = Math.round(Math.abs(v.ago));
  const at = s === 0 ? 'now' : v.ago > 0 ? `${s} s ago` : `in ${s} s`;
  const why = /** @type {Record<string, string>} */ (WHY)[v.why] ?? v.why;
  return `${v.total} counts in the last 120 s; t₀ ${at} (${why}).`;
}

/** Seconds of 1× time from frame `a` to `b`. @param {number} a @param {number} b */
export const secondsBetween = (a, b) => (b - a) / BIN_FRAMES;

/**
 * Size `canvas` to `w` × `h` CSS px at the device pixel ratio and run
 * `draw` in CSS px; null (nothing drawn) while the mode has no width.
 * @template T
 * @param {HTMLCanvasElement} canvas @param {number} w @param {number} h
 * @param {(g: CanvasRenderingContext2D, size: { w: number, h: number }) => T} draw
 * @returns {T | null}
 */
export function paintCanvas(canvas, w, h, draw) {
  if (!(w > 0)) return null;
  const dpr = globalThis.devicePixelRatio || 1;
  [canvas.width, canvas.height] = [Math.round(w * dpr), Math.round(h * dpr)];
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return draw(g, { w, h });
}

/**
 * The canvas's accessible name: the rate's range and the curve, or the note.
 * @param {{ placed: boolean, bins: { counts: Int32Array }, legend: string }} view @param {string | null} note
 */
export function canvasLabel(view, note) {
  if (!view.placed) return note ?? '';
  const curve = view.legend ? `, with the ${view.legend}` : '';
  return `Detector count rate over the last 120 s, up to ${Math.max(0, ...view.bins.counts)} per second${curve}`; // prettier-ignore
}

/**
 * The curve's label and its Illustrative_Marker (Req 46.6: always, since
 * the counter is ideal).
 * @param {HTMLElement} el @param {string} text @param {string} why
 */
export function paintLabel(el, text, why) {
  const tag = Object.assign(document.createElement('span'), { className: 'illustrative-tag', textContent: 'illustrative', title: why }); // prettier-ignore
  tag.setAttribute('role', 'note');
  tag.setAttribute('aria-label', `illustrative: ${why}`);
  el.replaceChildren(text, ' ', tag);
}

/**
 * The picker's options: "Most decays" (the default) and each nuclide, with
 * `chosen` selected; rebuilt only when they change.
 * @param {HTMLSelectElement} sel
 * @param {import('#sim/radiationDetectorNuclide.js').NuclideChoice[]} list @param {string} chosen
 */
export function paintPicker(sel, list, chosen) {
  const name = (/** @type {import('#sim/radiationDetectorNuclide.js').NuclideChoice} */ c) => nuclideText(c.z, c.n); // prettier-ignore
  const opts = [['auto', `Most decays${list[0] ? `: ${name(list[0])}` : ''}`]];
  for (const c of list) opts.push([c.key, `${name(c)} · ${c.decays} decays · ${c.atoms} atoms`]);
  const sig = JSON.stringify(opts);
  if (sel.dataset.sig !== sig) {
    sel.replaceChildren(...opts.map(([value, text]) => Object.assign(document.createElement('option'), { value, textContent: text }))); // prettier-ignore
    sel.dataset.sig = sig;
  }
  sel.value = chosen;
}
