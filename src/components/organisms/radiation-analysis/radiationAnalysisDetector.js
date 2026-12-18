/**
 * The Radiation_Analysis Detector mode: the Detector_Plot (subatomic-expansion
 * task 13.20; Req 46.1–46.7; design Component 26 "Detector_Plot", OD26).
 * `mountDetector(el, ctx)` is the mode's `mount` (radiationAnalysisModes.js).
 *
 * While mounted (the tab has shown and the panel is open; nothing runs while
 * closed) it listens to `onGeigerHit` (each hit's frame into the 1 s bins,
 * radiationDetector.js), the sources' SOURCE_EVENT (the last
 * Radioactive_Source or Neutron_Source, one list, stopping anchors), the
 * SCENE_BEAM_EVENT (the scene beam stopping anchors, task 15.5, Req 52.5) and the
 * Decay_Speed_Control's state (a factor change is marked and anchors). Each
 * Snapshot (`tick`) and draw checks for a new epoch (a load empties the
 * plot and anchors) and a detector placed or moved (decision: anchors, or
 * R₀ would average time with no detector). Mounting and Re-anchor anchor.
 * The curve's nuclide: the most Decay_Events since t₀, or the picker's
 * (radiationDetectorNuclide.js). Freeze holds the plotted bins and t₀
 * while the counting goes on.
 * @module components/organisms/radiation-analysis/radiationAnalysisDetector
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { loadFullTier } from '#sim/nuclideFull.js';
import { nuclideText } from '#sim/nuclideFormat.js';
import { shownSeconds } from '#sim/decayClock.js';
import { speedView, subscribe } from '#sim/decaySpeedState.js';
import { radiationStore } from '#sim/radiationStore.js';
import * as D from '#sim/radiationDetector.js';
import * as N from '#sim/radiationDetectorNuclide.js';
import { drawDetector } from '#sim/radiationDetectorDraw.js';
import { geiger, onGeigerHit } from '#pages/sandbox/sandboxFieldRadiationGeiger.js';
import { SOURCE_EVENT, sources } from '#pages/sandbox/sandboxFieldRadiationSource.js';
import { SCENE_BEAM_EVENT } from '#pages/sandbox/sandboxFieldBeamControl.js';
import { DETECTOR_MARKUP, canvasLabel, noteText, paintCanvas } from './radiationAnalysisDetectorDom.js'; // prettier-ignore
import { paintLabel, paintPicker, secondsBetween } from './radiationAnalysisDetectorDom.js';

/** The canvas height, CSS px. */
export const CANVAS_H = 180;
/** The client's epoch, which a Decay_Speed_Control change belongs to. */
const clientEpoch = () => (typeof bridge.client?.epoch === 'function' ? bridge.client.epoch() : bridge.lastEpoch); // prettier-ignore

/**
 * Mount the Detector_Plot in `el`; the view also carries its `detector` and
 * display state `view` (tests, live checks).
 * @param {HTMLElement} el @param {import('./radiationAnalysisModes.js').ModeContext} ctx
 * @returns {import('./radiationAnalysisModes.js').ModeView}
 */
export function mountDetector(el, ctx) {
  el.innerHTML = DETECTOR_MARKUP;
  const placeholder = /** @type {HTMLElement | null} */ (el.parentElement?.querySelector('[data-ra-placeholder]') ?? null); // prettier-ignore
  if (placeholder) placeholder.hidden = true;
  const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (el.querySelector(s));
  const [canvas, note, label] = [q('[data-ra-detector-canvas]'), q('[data-ra-detector-note]'), q('[data-ra-curve-label]')]; // prettier-ignore
  const sel = /** @type {HTMLSelectElement} */ (q('[data-ra-nuclide]'));
  const d = D.createDetector(SimState.simFrame ?? 0, bridge.lastEpoch);
  const now = () => Math.max(SimState.simFrame ?? 0, d.now);
  let base = N.decayBase(radiationStore());
  /** @type {{ chosen: string, frozen: D.Detector | null, det: any, had: boolean, dirty: boolean, painted: number, last: any, drawn: any, curve: any, choice: any }} */
  const v = { chosen: 'auto', frozen: null, det: geiger(), had: sources().length > 0, dirty: true, painted: NaN, last: ctx, drawn: null, curve: null, choice: null }; // prettier-ignore
  const anchor = (/** @type {string} */ why) => {
    D.anchorAt(d, now(), why);
    base = N.decayBase(radiationStore());
    v.dirty = true;
  };

  function sync() {
    if (!Object.is(bridge.lastEpoch, d.epoch)) {
      D.resetDetector(d, SimState.simFrame ?? 0, bridge.lastEpoch);
      [base, v.dirty] = [N.decayBase(null), true];
    }
    if (geiger() !== v.det) {
      v.det = geiger();
      if (v.det) anchor('detector');
      v.dirty = true;
    }
    D.advance(d, SimState.simFrame ?? 0);
  }

  function paint(/** @type {import('./radiationAnalysisModes.js').ModeContext} */ c) {
    sync();
    const shown = c.frozen ? (v.frozen ??= { ...d, counts: d.counts.slice(), slot: d.slot.slice(), marks: [...d.marks] }) : ((v.frozen = null), d); // prettier-ignore
    const list = N.nuclideChoices(N.decaysSince(c.store, base), N.presentNuclides(SimState.atoms), v.chosen); // prettier-ignore
    const pick = list.find((x) => x.key === v.chosen) ?? list[0] ?? null;
    const s = speedView().factor;
    const hl = pick ? N.tableHalfLife(pick.z, pick.n) : null;
    const tShown = hl && s ? shownSeconds(hl.s, s) : NaN;
    v.curve = D.expectedCurve(shown, tShown);
    v.choice = pick;
    const placed = Boolean(geiger());
    const legend = pick && Number.isFinite(tShown) ? `${nuclideText(pick.z, pick.n)} curve, T ${N.shownText(tShown)}` : ''; // prettier-ignore
    const view = { placed, bins: D.shownBins(shown), t0: shown.t0, curve: v.curve, marks: shown.marks, legend }; // prettier-ignore
    v.drawn = paintCanvas(/** @type {HTMLCanvasElement} */ (canvas), Math.round(el.clientWidth), CANVAS_H, (g, size) => drawDetector(g, size, view)) ?? v.drawn; // prettier-ignore
    const total = view.bins.counts.reduce((a, n) => a + n, 0);
    note.textContent = noteText({ placed, total, ago: secondsBetween(shown.t0, D.binOf(shown.now) * D.BIN_FRAMES), why: shown.why }); // prettier-ignore
    canvas.setAttribute('aria-label', canvasLabel(view, note.textContent));
    paintLabel(label, N.curveLabel(pick, s, v.curve), N.detectorWhy(s, Boolean(hl?.full)));
    label.hidden = !placed; // nothing is measured without a detector
    paintPicker(sel, list, list.some((x) => x.key === v.chosen) ? v.chosen : 'auto');
    [v.painted, v.dirty] = [D.binOf(d.now), false];
  }

  const offHit = onGeigerHit((e) => {
    D.addHit(d, e.frame);
    v.dirty = true;
  });
  D.trackClock(d, speedView().factor, clientEpoch(), now());
  // An anchor repaints at once, so it shows while paused (no Snapshot, no tick).
  const offClock = subscribe((sv) => {
    v.dirty = true;
    if (!D.trackClock(d, sv.factor, clientEpoch(), now())) return;
    base = N.decayBase(radiationStore());
    paint(v.last);
  });
  const repaintAt = (/** @type {string} */ why) => (anchor(why), paint(v.last));
  // The last source stopping, or the scene beam (task 15.5): `why` 'source' or 'beam'.
  const onSource = (/** @type {Event} */ e) => {
    const was = v.had;
    v.had = sources().length > 0;
    const why = e.type === SCENE_BEAM_EVENT ? (/** @type {CustomEvent} */ (e).detail?.on === false ? 'beam' : '') : was && !v.had ? 'source' : ''; // prettier-ignore
    if (why) repaintAt(why);
  };
  for (const t of [SOURCE_EVENT, SCENE_BEAM_EVENT]) document.addEventListener(t, onSource);
  void loadFullTier().then(() => void (v.dirty = true)); // ¹n's and the Full_Tier-only half-lives
  el.addEventListener('click', (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest?.('[data-ra-reanchor]')) repaintAt('press');
  });
  sel.addEventListener('change', () => {
    v.chosen = sel.value;
    paint(v.last);
  });

  return {
    draw(c) {
      v.last = c;
      paint(c);
    },
    tick() {
      sync();
      return v.dirty || D.binOf(d.now) !== v.painted;
    },
    destroy() {
      offHit();
      offClock();
      for (const t of [SOURCE_EVENT, SCENE_BEAM_EVENT]) document.removeEventListener(t, onSource);
      el.replaceChildren();
      if (placeholder) placeholder.hidden = false;
    },
    detector: d,
    view: v,
  };
}
