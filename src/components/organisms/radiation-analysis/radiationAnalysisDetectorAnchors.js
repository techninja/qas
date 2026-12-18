/**
 * What re-anchors the Detector_Plot (subatomic-expansion tasks 13.20 and
 * 15.5; Req 46.3, 46.5, 52.5; design Component 26 "Anchor"), split from
 * radiationAnalysisDetector.js in task 15.6. `bindAnchors(el, h)` calls
 * - `h.anchor('source')` when the source list goes from some sources to
 *   none (SOURCE_EVENT; the Radioactive_Source and the Neutron_Source share
 *   the list),
 * - `h.anchor('beam')` when the scene beam stops (SCENE_BEAM_EVENT with
 *   `on: false`; a restart does not anchor),
 * - `h.anchor('press')` on a Re-anchor tap in `el`,
 * - `h.clock(factor)` on each Decay_Speed_Control state (the mount marks a
 *   factor change and anchors),
 * and returns the removal of every listener.
 * @module components/organisms/radiation-analysis/radiationAnalysisDetectorAnchors
 */
import { subscribe } from '#sim/decaySpeedState.js';
import { SOURCE_EVENT, sources } from '#pages/sandbox/sandboxFieldRadiationSource.js';
import { SCENE_BEAM_EVENT } from '#pages/sandbox/sandboxFieldBeamControl.js';

/**
 * Listen for the anchor events on the document and in `el`.
 * @param {HTMLElement} el
 * @param {{ anchor: (why: string) => void, clock: (factor: number | null) => void }} h
 * @returns {() => void} the removal
 */
export function bindAnchors(el, h) {
  let had = sources().length > 0;
  const onSource = (/** @type {Event} */ e) => {
    const was = had;
    had = sources().length > 0;
    const on = /** @type {CustomEvent} */ (e).detail?.on;
    const why = e.type === SCENE_BEAM_EVENT ? (on === false ? 'beam' : '') : was && !had ? 'source' : ''; // prettier-ignore
    if (why) h.anchor(why);
  };
  const onClick = (/** @type {Event} */ e) => {
    if (/** @type {HTMLElement} */ (e.target).closest?.('[data-ra-reanchor]')) h.anchor('press');
  };
  for (const t of [SOURCE_EVENT, SCENE_BEAM_EVENT]) document.addEventListener(t, onSource);
  el.addEventListener('click', onClick);
  const offClock = subscribe((sv) => h.clock(sv.factor));
  return () => {
    offClock();
    for (const t of [SOURCE_EVENT, SCENE_BEAM_EVENT]) document.removeEventListener(t, onSource);
    el.removeEventListener('click', onClick);
  };
}
