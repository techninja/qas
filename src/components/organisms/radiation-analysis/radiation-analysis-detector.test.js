/**
 * The Radiation_Analysis Detector mode, the Detector_Plot (subatomic-expansion
 * task 13.20; Req 46.1–46.7; design Component 26 "Detector_Plot"), with the
 * real toolbar and the page's `analysis` binding, at 1024 × 768 and
 * 768 × 1024, on the page's Geiger_Counter (`placeGeiger`, `countGeiger`
 * over synthetic Photon_Rays) and a stand-in client for the
 * Decay_Speed_Control:
 * - mounted, it replaces the placeholder and, with no detector, says how
 *   to place one; its Re-anchor and nuclide picker are 44 px targets;
 * - placing the detector anchors; γ hits falling as ¹²⁸I at
 *   neutron_activation's clock are not counted under the default ¹²⁸I
 *   decays (task 15.6), and under All hits give an Expected_Curve with
 *   T_shown 5.0 s and R₀ the rate at t₀, which the later bins follow; the
 *   label names the nuclide, t½, the factor, T_shown, what it counts and
 *   the Illustrative_Marker;
 * - a Decay_Clock change is marked and anchors; so do the last source
 *   stopping, the scene beam stopping (task 15.5, Req 52.5) and Re-anchor;
 *   Freeze holds the bins;
 * - removing the detector brings back the no-detector state; closing the
 *   panel unsubscribes (a later hit reaches no plot).
 * **Validates: Requirements 46.1, 46.2, 46.3, 46.4, 46.5, 46.6, 46.7, 52.5, 53.2**
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifySnapshot, notifyTrackDelivery } from '#sim/snapshotTick.js';
import { choose, forgetDecaySpeed } from '#sim/decaySpeedState.js';
import { DECAY_COLUMNS, DECAY_STRIDE } from '#sim/simCoreDecayCmds.js';
import { curveRate } from '#sim/radiationDetector.js';
import { NO_DETECTOR_TEXT } from '#sim/radiationDetectorDraw.js';
import { countGeiger, placeGeiger, removeGeiger } from '#pages/sandbox/sandboxFieldRadiationGeiger.js'; // prettier-ignore
import { clearSources, placeSource, stopSources } from '#pages/sandbox/sandboxFieldRadiationSource.js'; // prettier-ignore
import { setSceneBeam } from '#pages/sandbox/sandboxFieldBeamControl.js';
import { sessionOf } from './radiationAnalysisSession.js';
import { REDRAW_MS } from './radiationAnalysisModes.js';
import { $, TABLETS, box, content, delivery, item, leave, page, settle, styles } from './radiationAnalysisTestKit.js'; // prettier-ignore

const BOX = [1000, 1000, 400];
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
/** A Snapshot at `frame` (the shown view's tick), then the redraw. */
async function at(/** @type {number} */ frame) {
  SimState.simFrame = frame;
  notifySnapshot();
  await wait(REDRAW_MS + 30);
  await settle();
}
/** `n` γ rays across the detector at `frame`, counted as the page counts them. */
function hits(/** @type {number} */ frame, /** @type {number} */ n) {
  const rays = Float64Array.from(Array.from({ length: n }, () => [0, 500, 0, 1000, 500, 0, 4.4e5, 1]).flat()); // prettier-ignore
  return countGeiger(/** @type {any} */ ({ epoch: 1, frame, trackVerts: new Float64Array(0), nTrackVerts: 0, photonRays: rays, nPhotonRays: n })); // prettier-ignore
}
/** A delivery of `n` ¹²⁸I β⁻ decays at `frame`. */
function decays(/** @type {number} */ frame, /** @type {number} */ n) {
  const row = Array(DECAY_STRIDE).fill(0);
  for (const [k, x] of Object.entries({ frame, z0: 53, n0: 75, mode: 1, first_particle: -1, parent_particle: -1 })) row[DECAY_COLUMNS.indexOf(k)] = x; // prettier-ignore
  return { ...delivery([], frame), decayEvents: Float64Array.from(Array(n).fill(row).flat()), nDecay: n }; // prettier-ignore
}
const view = () => /** @type {any} */ (sessionOf(content())?.views.get('detector'));
const note = () => $('[data-ra-detector-note]').textContent?.trim();
const label = () => $('[data-ra-curve-label]').textContent?.trim();
/** The ¹²⁸I-like counts of second k: 40 /s at t₀, halving every 5 s (mean over the second, rounded). */
const count = (/** @type {number} */ k) => Math.round(40 * 2 ** (-k / 5) * (1 - 2 ** (-1 / 5)) * (5 / Math.LN2)); // prettier-ignore

describe('Radiation_Analysis Detector_Plot', () => {
  before(styles);
  beforeEach(() => {
    Object.assign(SimState, { subatomic: true, simFrame: 0, activeExperiment: 'neutron_activation', atoms: [] }); // prettier-ignore
    bridge.lastEpoch = 1;
    // A stand-in client: epoch 1, a `decayScale` reply with its scale.
    bridge.client = /** @type {any} */ ({ epoch: () => 1, request: async (/** @type {string} */ t, /** @type {any} */ a) => (t === 'decayScale' ? { ok: true, scale: a.scale } : {}) }); // prettier-ignore
  });
  afterEach(async () => {
    removeGeiger();
    clearSources();
    forgetDecaySpeed();
    Object.assign(SimState, { simFrame: 0, activeExperiment: null });
    Object.assign(bridge, { lastEpoch: -1, client: null });
    await leave();
  });

  it('says how to place a detector, then plots its rate against the ¹²⁸I curve, at both tablet viewports', async function () {
    this.timeout(30000);
    for (const [w, h] of TABLETS) {
      SimState.simFrame = 0;
      await choose('scene'); // neutron_activation's own clock, 3.33×10¹⁵
      const { root } = await page(w, h);
      item(root, 'analysis').click();
      await settle();
      /** @type {HTMLElement} */ (content().querySelector('[data-ra-tab="detector"]')).click();
      await at(0);
      expect([$('[data-ra-panel="detector"] [data-ra-placeholder]').hidden, note(), view().view.drawn.message, $('[data-ra-curve-label]').hidden]).to.deep.equal([true, `${NO_DETECTOR_TEXT}.`, NO_DETECTOR_TEXT, true]); // prettier-ignore
      const canvas = $('[data-ra-detector-canvas]');
      expect([Math.round(box(canvas).width) > 250, Math.round(box(canvas).height)], `${w}×${h}`).to.deep.equal([true, 180]); // prettier-ignore
      for (const c of [$('[data-ra-reanchor]'), $('[data-ra-nuclide]'), $('[data-ra-from]')]) {
        c.scrollIntoView({ block: 'nearest' });
        const r = box(c);
        expect([r.width >= 44, r.height >= 44, r.left >= 0 && r.right <= innerWidth], `${c.getAttribute('aria-label')} at ${w}×${h}`).to.deep.equal([true, true, true]); // prettier-ignore
      }
      placeGeiger({ x: 500, y: 500, z: 0 }, BOX);
      await at(0);
      expect(view().detector.why, 'placing the detector anchors').to.equal('detector');
      notifyTrackDelivery(/** @type {any} */ (decays(10, 3)));
      for (let k = 0; k < 20; k++) expect(hits(60 * k + 30, count(k))).to.equal(count(k));
      await at(60 * 21);
      // Task 15.6 (Req 53.2): the counts default to ¹²⁸I's decays, which these γ rays are not; All hits counts them.
      const from = /** @type {HTMLSelectElement} */ ($('[data-ra-from]'));
      expect([from.value, view().view.counted, view().view.drawn.max, note()]).to.deep.equal(['nuclide', '53:75', 0, '0 counts from ¹²⁸I decays in the last 120 s; t₀ 21 s ago (the detector was placed).']); // prettier-ignore
      from.value = 'all';
      from.dispatchEvent(new Event('change', { bubbles: true }));
      await settle();
      const c = view().view.curve;
      expect([c.t0, c.tShownS.toFixed(3), Math.abs(c.r0 - 40) < 1.5], 'R₀ is the rate at t₀').to.deep.equal([0, '5.003', true]); // prettier-ignore
      for (let k = 5; k < 20; k++) expect(Math.abs(curveRate(c, 60 * k + 30) - count(k)), `second ${k}`).to.be.below(1.5); // prettier-ignore
      expect(label()).to.match(/^Expected curve: ¹²⁸I · t½ 24\.99 min \(NUBASE2020\) · decay clock ×3\.3×10¹⁵ · shown half-life 5\.0 s · R₀ \d+\.\d \/s at t₀ \(5 s mean \d+\.\d+ \/s\)\. Counting every hit\. illustrative$/); // prettier-ignore
      expect($('[data-ra-curve-label] .illustrative-tag').getAttribute('aria-label')).to.contain('ideal counter'); // prettier-ignore
      const total = Array.from({ length: 20 }, (_, k) => count(k)).reduce((a, n) => a + n, 0);
      expect(note()).to.equal(`${total} counts in the last 120 s; t₀ 21 s ago (the detector was placed).`); // prettier-ignore
      expect([view().view.drawn.points > 5, view().view.drawn.t0Shown, canvas.getAttribute('aria-label')]).to.deep.equal([true, true, `Detector count rate over the last 120 s, up to ${count(0)} per second, with the ¹²⁸I curve, T 5.0 s`]); // prettier-ignore
      expect([...$('[data-ra-nuclide]').querySelectorAll('option')].map((o) => o.textContent)).to.deep.equal(['Most decays: ¹²⁸I', '¹²⁸I · 3 decays · 0 atoms']); // prettier-ignore
      await leave();
      removeGeiger();
      forgetDecaySpeed();
    }
  });

  it('marks a Decay_Clock change, anchors on a source stopping and Re-anchor, holds while frozen, and stops on close', async function () {
    this.timeout(30000);
    for (const [w, h] of TABLETS) {
      SimState.simFrame = 0;
      await choose('scene');
      const { root } = await page(w, h);
      item(root, 'analysis').click();
      await settle();
      /** @type {HTMLElement} */ (content().querySelector('[data-ra-tab="detector"]')).click();
      placeGeiger({ x: 500, y: 500, z: 0 }, BOX);
      await at(600);
      expect(view().detector.why, 'already placed when the plot opened').to.equal('open');
      await choose('1000000000000');
      await at(600);
      expect([view().detector.why, view().view.drawn.marks, view().detector.marks], `${w}×${h}`).to.deep.equal(['clock', 1, [{ frame: 600, factor: 1e12 }]]); // prettier-ignore
      expect(note()).to.equal('0 counts in the last 120 s; t₀ now (the decay clock changed).');
      placeSource({ x: 100, y: 100, z: 0 }, null, 660);
      stopSources();
      await at(700);
      expect(view().detector.why, 'the last source stopping anchors').to.equal('source');
      // Task 15.5 (Req 52.5): the scene beam stopping anchors too; restarting it does not. No free
      // neutron is in the particle mirror, so task 15.6's wait is zero frames (see -wait.test.js).
      SimState.currentIgnition = /** @type {any} */ ({ type: 'beam', mode: 'thermal', el_a: 4, count: 1, frames: 45 }); // prettier-ignore
      setSceneBeam(false, document, () => {});
      await at(705);
      expect([view().detector.why, view().detector.t0]).to.deep.equal(['beam', 720]);
      expect(note()).to.match(/^0 counts in the last 120 s; t₀ in 1 s \(the scene beam stopped\)\.$/); // prettier-ignore
      setSceneBeam(true, document, () => {});
      expect(view().detector.why, 'a restart does not anchor').to.equal('beam');
      SimState.currentIgnition = null;
      $('[data-ra-reanchor]').click();
      await settle();
      expect([view().detector.why, view().detector.t0]).to.deep.equal(['press', 720]);
      $('[data-ra-freeze]').click();
      await at(700); // the frozen copy is taken at this redraw
      hits(730, 4);
      await at(800);
      expect(view().view.drawn.max, 'frozen: the hit is not plotted').to.equal(0);
      $('[data-ra-freeze]').click();
      await at(800);
      expect(view().view.drawn.max, 'unfrozen').to.equal(4);
      removeGeiger();
      await at(810);
      expect([note(), view().view.drawn.message]).to.deep.equal([`${NO_DETECTOR_TEXT}.`, NO_DETECTOR_TEXT]); // prettier-ignore
      const v = view();
      item(root, 'analysis').click();
      await settle();
      placeGeiger({ x: 500, y: 500, z: 0 }, BOX);
      hits(900, 5);
      expect(v.detector.total, 'closed: no listener').to.equal(4);
      await leave();
      removeGeiger();
      forgetDecaySpeed();
    }
  });
});
