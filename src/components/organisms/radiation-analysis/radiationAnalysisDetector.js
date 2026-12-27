/**
 * The Radiation_Analysis Detector mode: the Detector_Plot (subatomic-expansion
 * task 13.20; Req 46.1–46.7; design Component 26 "Detector_Plot", OD26).
 * `mountDetector(el, ctx)` is the mode's `mount` (radiationAnalysisModes.js).
 *
 * While mounted (the tab has shown and the panel is open; nothing runs while
 * closed) it listens to `onGeigerHit` (each hit into the 1 s bins), the
 * anchor events (radiationAnalysisDetectorAnchors.js) and the
 * Decay_Speed_Control's state (a factor change is marked and anchors). Each
 * Snapshot (`tick`) and draw checks for a new epoch (a load empties the
 * plot and anchors), a detector placed or moved (decision: anchors) and the
 * free neutrons a stop waits for (task 15.6, radiationDetectorWait.js).
 * Mounting anchors. The curve's nuclide: the most Decay_Events since t₀, or
 * the picker's. Counts from (task 15.6, Req 53, OD31): the curve's nuclide's
 * decays (the default) or every hit, by source (radiationDetectorCounts.js;
 * a hit waits for its link). Freeze holds every source's bins, t₀ and wait.
 * @module components/organisms/radiation-analysis/radiationAnalysisDetector
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { loadFullTier } from '#sim/nuclideFull.js';
import { nuclideText } from '#sim/nuclideFormat.js';
import { shownSeconds } from '#sim/decayClock.js';
import { speedView } from '#sim/decaySpeedState.js';
import { radiationStore } from '#sim/radiationStore.js';
import * as D from '#sim/radiationDetector.js';
import * as C from '#sim/radiationDetectorCounts.js';
import * as N from '#sim/radiationDetectorNuclide.js';
import * as W from '#sim/radiationDetectorWait.js';
import { drawDetector } from '#sim/radiationDetectorDraw.js';
import { geiger, onGeigerHit } from '#pages/sandbox/sandboxFieldRadiationGeiger.js';
import { bindAnchors } from './radiationAnalysisDetectorAnchors.js';
import { DETECTOR_MARKUP, FROM_NUCLIDE, canvasLabel, noteText, paintCanvas } from './radiationAnalysisDetectorDom.js'; // prettier-ignore
import { paintFrom, paintLabel, paintPicker, secondsBetween } from './radiationAnalysisDetectorDom.js'; // prettier-ignore

/** The canvas height, CSS px. */
export const CANVAS_H = 180;
/** The client's epoch, which a Decay_Speed_Control change belongs to. */
const clientEpoch = () => (typeof bridge.client?.epoch === 'function' ? bridge.client.epoch() : bridge.lastEpoch); // prettier-ignore

/**
 * Mount the Detector_Plot in `el`; the view also carries its all-hits `detector`, its
 * `counts` by source and display state `view` (tests, live checks).
 * @param {HTMLElement} el @param {import('./radiationAnalysisModes.js').ModeContext} ctx
 * @returns {import('./radiationAnalysisModes.js').ModeView}
 */
export function mountDetector(el, ctx) {
  el.innerHTML = DETECTOR_MARKUP;
  const placeholder = /** @type {HTMLElement | null} */ (el.parentElement?.querySelector('[data-ra-placeholder]') ?? null); // prettier-ignore
  if (placeholder) placeholder.hidden = true;
  const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (el.querySelector(s));
  const [canvas, note, label] = [q('[data-ra-detector-canvas]'), q('[data-ra-detector-note]'), q('[data-ra-curve-label]')]; // prettier-ignore
  const [sel, fromSel] = /** @type {HTMLSelectElement[]} */ ([q('[data-ra-nuclide]'), q('[data-ra-from]')]); // prettier-ignore
  const counts = C.createCounts(D.createDetector(SimState.simFrame ?? 0, bridge.lastEpoch));
  const d = counts.all;
  const now = () => Math.max(SimState.simFrame ?? 0, d.now);
  let base = N.decayBase(radiationStore());
  /** @type {{ chosen: string, from: string, counted: string, frozen: C.Counts | null, det: any, dirty: boolean, painted: number, last: any, drawn: any, curve: any, choice: any }} */
  const v = { chosen: 'auto', from: FROM_NUCLIDE, counted: C.FROM_ALL, frozen: null, det: geiger(), dirty: true, painted: NaN, last: ctx, drawn: null, curve: null, choice: null }; // prettier-ignore
  // A stop that emits neutrons (`neutrons`) waits for the free neutrons; every other event anchors now.
  const anchor = (/** @type {string} */ why, neutrons = false) => {
    v.dirty = true;
    if (W.anchorOrWait(counts, why, now(), neutrons)) base = N.decayBase(radiationStore());
  };

  function sync() {
    if (!Object.is(bridge.lastEpoch, d.epoch)) {
      D.resetDetector(d, SimState.simFrame ?? 0, bridge.lastEpoch);
      C.clearCounts(counts);
      [base, v.dirty] = [N.decayBase(null), true];
    }
    if (geiger() !== v.det) {
      v.det = geiger();
      if (v.det) anchor('detector');
      v.dirty = true;
    }
    D.advance(d, SimState.simFrame ?? 0);
    const w = W.settleWait(counts, now()); // anchors once no free neutron is left, or at the timeout
    if (w) void (w === W.WAITING ? (v.dirty = true) : anchor(w));
    if (C.settleCounts(counts) > 0) v.dirty = true; // the hits whose link has arrived
  }

  function paint(/** @type {import('./radiationAnalysisModes.js').ModeContext} */ c) {
    sync();
    const list = N.nuclideChoices(N.decaysSince(c.store, base), N.presentNuclides(SimState.atoms), v.chosen); // prettier-ignore
    const pick = list.find((x) => x.key === v.chosen) ?? list[0] ?? null;
    const counted = v.from === FROM_NUCLIDE ? pick : null; // every hit while no nuclide is here
    v.counted = counted?.key ?? C.FROM_ALL;
    const set = c.frozen ? (v.frozen ??= C.frozenCounts(counts)) : ((v.frozen = null), counts);
    const shown = C.detectorOf(set, v.counted);
    const s = speedView().factor;
    const hl = pick ? N.tableHalfLife(pick.z, pick.n) : null;
    const tShown = hl && s ? shownSeconds(hl.s, s) : NaN;
    v.curve = set.wait ? null : D.expectedCurve(shown, tShown); // no curve while t₀ waits for the neutrons
    v.choice = pick;
    const [placed, from] = [Boolean(geiger()), counted ? N.countsName(counted) : ''];
    const legend = pick && !set.wait && Number.isFinite(tShown) ? `${nuclideText(pick.z, pick.n)} curve, T ${N.shownText(tShown)}` : ''; // prettier-ignore
    const rate = counted ? `${nuclideText(counted.z, counted.n)} counts /s` : 'counts /s';
    const view = { placed, bins: D.shownBins(shown), t0: shown.t0, curve: v.curve, marks: shown.marks, legend, rate, from, waiting: set.wait ? W.waitShort(set.wait.left) : '' }; // prettier-ignore
    v.drawn = paintCanvas(/** @type {HTMLCanvasElement} */ (canvas), Math.round(el.clientWidth), CANVAS_H, (g, size) => drawDetector(g, size, view)) ?? v.drawn; // prettier-ignore
    const total = view.bins.counts.reduce((a, n) => a + n, 0);
    note.textContent = noteText({ placed, total, ago: secondsBetween(shown.t0, D.binOf(shown.now) * D.BIN_FRAMES), why: shown.why, from, wait: set.wait ? W.waitNote(set.wait.left, pick) : '' }); // prettier-ignore
    canvas.setAttribute('aria-label', canvasLabel(view, note.textContent));
    paintLabel(label, `${N.curveLabel(pick, s, v.curve, Boolean(set.wait))} ${N.countsText(counted)}`, N.detectorWhy(s, Boolean(hl?.full))); // prettier-ignore
    label.hidden = !placed; // nothing is measured without a detector
    paintPicker(sel, list, list.some((x) => x.key === v.chosen) ? v.chosen : 'auto');
    paintFrom(fromSel, pick, v.from);
    [v.painted, v.dirty] = [D.binOf(d.now), false];
  }

  const offHit = onGeigerHit((e) => void ((v.dirty = true), C.takeHit(counts, e)));
  D.trackClock(d, speedView().factor, clientEpoch(), now());
  // An anchor repaints at once, so it shows while paused (no Snapshot, no tick).
  const offAnchors = bindAnchors(el, {
    anchor: (why, neutrons) => (anchor(why, neutrons), paint(v.last)),
    clock(factor) {
      v.dirty = true;
      if (!D.trackClock(d, factor, clientEpoch(), now())) return;
      [base, counts.wait] = [N.decayBase(radiationStore()), null]; // it anchored: a wait ends
      paint(v.last);
    },
  });
  void loadFullTier().then(() => void (v.dirty = true)); // ¹n's and the Full_Tier-only half-lives
  el.addEventListener('change', (e) => {
    if (e.target === sel) v.chosen = sel.value;
    else if (e.target === fromSel) v.from = fromSel.value;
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
      offAnchors();
      el.replaceChildren();
      if (placeholder) placeholder.hidden = false;
    },
    detector: d,
    counts,
    view: v,
  };
}
