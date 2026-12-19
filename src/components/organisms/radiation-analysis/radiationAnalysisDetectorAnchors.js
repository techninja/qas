/**
 * What re-anchors the Detector_Plot (subatomic-expansion tasks 13.20 and
 * 15.5; Req 46.3, 46.5, 52.5; design Component 26 "Anchor"), split from
 * radiationAnalysisDetector.js in task 15.6. `bindAnchors(el, h)` calls
 * - `h.anchor('source', neutrons)` when the source list goes from some
 *   sources to none (SOURCE_EVENT; the Radioactive_Source and the
 *   Neutron_Source share the list), `neutrons` true when a Neutron_Source
 *   was among them,
 * - `h.anchor('beam', neutrons)` when the scene beam stops (SCENE_BEAM_EVENT
 *   with `on: false`; a restart does not anchor), `neutrons` true for a
 *   neutron beam,
 * - `h.anchor('press')` on a Re-anchor tap in `el`,
 * - `h.clock(factor)` on each Decay_Speed_Control state (the mount marks a
 *   factor change and anchors),
 * and returns the removal of every listener. A stop with `neutrons` waits
 * for the free neutrons (task 15.6, radiationDetectorWait.js).
 * @module components/organisms/radiation-analysis/radiationAnalysisDetectorAnchors
 */
import { subscribe } from '#sim/decaySpeedState.js';
import { sourceKind } from '#sim/radiationSources.js';
import { PARTICLE_KINDS } from '#sim/simProtocolLayout.js';
import { SOURCE_EVENT, sources } from '#pages/sandbox/sandboxFieldRadiationSource.js';
import { SCENE_BEAM_EVENT, sceneBeamMeta } from '#pages/sandbox/sandboxFieldBeamControl.js';

/** Whether a placed source emits neutrons (a Neutron_Source kind). */
const neutronSource = () => sources().some((s) => sourceKind(s.kind)?.particle === 'neutron');
/** Whether the loaded scene's beam emits neutrons. */
const neutronBeam = () => PARTICLE_KINDS[/** @type {any} */ (sceneBeamMeta())?.el_a] === 'neutron';

/**
 * Listen for the anchor events on the document and in `el`.
 * @param {HTMLElement} el
 * @param {{ anchor: (why: string, neutrons?: boolean) => void, clock: (factor: number | null) => void }} h
 * @returns {() => void} the removal
 */
export function bindAnchors(el, h) {
  let [had, hadN] = [sources().length > 0, neutronSource()];
  const onSource = (/** @type {Event} */ e) => {
    const [was, wasN] = [had, hadN];
    [had, hadN] = [sources().length > 0, neutronSource()];
    if (e.type === SCENE_BEAM_EVENT) {
      if (/** @type {CustomEvent} */ (e).detail?.on === false) h.anchor('beam', neutronBeam());
    } else if (was && !had) h.anchor('source', wasN);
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
