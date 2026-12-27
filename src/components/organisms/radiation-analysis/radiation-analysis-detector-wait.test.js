/**
 * The Detector_Plot's wait for the free neutrons (subatomic-expansion task 15.6, the maintainer's
 * decision after its live check; design Component 28, OD31), with the real toolbar and the
 * page's `analysis` binding, at 1024 × 768 and 768 × 1024. The free neutrons are set in the
 * page's particle mirror (`mirrorParticles`, the Snapshot's `[id, kind, x, y, z, ke]` block):
 * - a Neutron_Source stop with neutrons in flight waits: the note says so and why, the plot
 *   draws the rate and the wait's line with no t₀ or curve, and the label and canvas name say it;
 * - a neutron scene beam stopping restarts the wait; the count follows the mirror;
 * - it anchors at the frame no neutron is left, with its reason;
 * - Re-anchor and a Decay_Clock change during a wait anchor at once;
 * - a Radioactive_Source stop anchors at once with neutrons in flight;
 * - 1800 frames after the stop it anchors anyway, and the note says neutrons were left.
 * **Validates: Requirements 46.3, 52.5, 53.3**
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifySnapshot } from '#sim/snapshotTick.js';
import { choose, forgetDecaySpeed } from '#sim/decaySpeedState.js';
import { COMP_FLAG } from '#sim/simProtocolLayout.js';
import { clearParticles, mirrorParticles } from '#sim/particleMirror.js';
import { placeGeiger, removeGeiger } from '#pages/sandbox/sandboxFieldRadiationGeiger.js';
import { chooseSourceKind, clearSources, placeSource, stopSources } from '#pages/sandbox/sandboxFieldRadiationSource.js'; // prettier-ignore
import { setSceneBeam } from '#pages/sandbox/sandboxFieldBeamControl.js';
import { sessionOf } from './radiationAnalysisSession.js';
import { REDRAW_MS } from './radiationAnalysisModes.js';
import { $, TABLETS, content, item, leave, page, settle, styles } from './radiationAnalysisTestKit.js'; // prettier-ignore

const BOX = [1000, 1000, 400];
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
/** A Snapshot at `frame` (the shown view's tick), then the redraw. */
async function at(/** @type {number} */ frame) {
  SimState.simFrame = frame;
  notifySnapshot();
  await wait(REDRAW_MS + 30);
  await settle();
}
/** `k` thermal neutrons in flight in the page's particle mirror. */
const neutrons = (/** @type {number} */ k) => mirrorParticles(/** @type {any} */ ({ subatomic: true, particles: Float64Array.from(Array.from({ length: k }, (_, i) => [i + 1, 4, 100 * i, 100, 0, 2.5e-5]).flat()), nParticles: k })); // prettier-ignore
/** Place a source of kind `kind` and stop the sources: the list goes to none. */
const stopOne = (/** @type {string} */ kind) => {
  chooseSourceKind(kind);
  placeSource({ x: 100, y: 100, z: 0 }, null, SimState.simFrame ?? 0);
  stopSources();
};
const view = () => /** @type {any} */ (sessionOf(content())?.views.get('detector'));
const note = () => $('[data-ra-detector-note]').textContent?.trim();
const anchored = () => [view().detector.why, view().detector.t0, view().counts.wait?.why ?? null];
const WAITING = (/** @type {number} */ n) => `Waiting for the free neutrons to clear (${n} left)…`;

describe('Radiation_Analysis Detector_Plot neutron wait', () => {
  before(styles);
  beforeEach(() => {
    // One ¹²⁸I present, so the curve's nuclide (and the counts) are ¹²⁸I's.
    Object.assign(SimState, { subatomic: true, simFrame: 0, activeExperiment: 'neutron_activation', atoms: [{ comp: { z: 53, n: 75, flags: COMP_FLAG.RADIOACTIVE } }] }); // prettier-ignore
    bridge.lastEpoch = 1;
    bridge.client = /** @type {any} */ ({ epoch: () => 1, request: async (/** @type {string} */ t, /** @type {any} */ a) => (t === 'decayScale' ? { ok: true, scale: a.scale } : {}) }); // prettier-ignore
  });
  afterEach(async () => {
    removeGeiger();
    clearSources();
    chooseSourceKind('alpha');
    clearParticles();
    forgetDecaySpeed();
    Object.assign(SimState, { simFrame: 0, activeExperiment: null, atoms: [], currentIgnition: null }); // prettier-ignore
    Object.assign(bridge, { lastEpoch: -1, client: null });
    await leave();
  });

  it('waits for the free neutrons after a neutron stop, anchors when none is left or at the timeout, and anchors at once otherwise', async function () {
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
      expect(anchored(), `${w}×${h}`).to.deep.equal(['open', 600, null]);
      // A Neutron_Source stop with 3 neutrons in flight waits.
      neutrons(3);
      stopOne('n-thermal');
      await at(610);
      const drawn = view().view.drawn;
      expect([...anchored(), view().view.curve, drawn.t0Shown, drawn.points, drawn.message]).to.deep.equal(['open', 600, 'source', null, false, 0, WAITING(3)]); // prettier-ignore
      expect(note()).to.equal(`${WAITING(3)} Neutrons in flight keep making new ¹²⁸I, so the decay curve starts once they are gone (at most 30 s after the stop). 0 counts from ¹²⁸I decays in the last 120 s.`); // prettier-ignore
      expect($('[data-ra-curve-label]').textContent).to.contain(' · R₀: measured over the 5 s after the free neutrons clear. Counting ¹²⁸I decays only'); // prettier-ignore
      expect($('[data-ra-detector-canvas]').getAttribute('aria-label')).to.equal(`Detector count rate of ¹²⁸I decays over the last 120 s, up to 0 per second. ${WAITING(3)}`); // prettier-ignore
      // The neutron scene beam stopping restarts it; the count follows the mirror.
      SimState.currentIgnition = /** @type {any} */ ({ type: 'beam', mode: 'thermal', el_a: 4, count: 1, frames: 45 }); // prettier-ignore
      setSceneBeam(false, document, () => {});
      neutrons(1);
      await at(650);
      expect([view().counts.wait, note().startsWith(WAITING(1))]).to.deep.equal([{ why: 'beam', from: 610, left: 1 }, true]); // prettier-ignore
      setSceneBeam(true, document, () => {});
      // None left: it anchors at that frame, t₀ at the next bin edge.
      neutrons(0);
      await at(1001);
      expect([...anchored(), view().detector.at, view().view.drawn.message]).to.deep.equal(['beam-clear', 1020, null, 1001, '']); // prettier-ignore
      expect(note()).to.equal('0 counts from ¹²⁸I decays in the last 120 s; t₀ in 1 s (the scene beam stopped and the free neutrons cleared).'); // prettier-ignore
      // Re-anchor during a wait anchors at once and ends it.
      neutrons(2);
      stopOne('n-thermal');
      await at(1100);
      expect(anchored()).to.deep.equal(['beam-clear', 1020, 'source']);
      $('[data-ra-reanchor]').click();
      await settle();
      expect(anchored()).to.deep.equal(['press', 1140, null]);
      // A Decay_Clock change during a wait anchors at once and ends it.
      stopOne('n-ambe');
      await choose('1000000000000');
      await at(1150);
      expect(anchored()).to.deep.equal(['clock', 1140, null]);
      // A Radioactive_Source stop anchors at once, neutrons in flight or not.
      stopOne('alpha');
      await at(1200);
      expect(anchored()).to.deep.equal(['source', 1200, null]);
      // The timeout: 1800 frames after the stop it anchors anyway.
      stopOne('n-thermal');
      await at(1200 + 1799);
      expect(anchored()).to.deep.equal(['source', 1200, 'source']);
      await at(3000);
      expect(anchored()).to.deep.equal(['source-timeout', 3000, null]);
      expect(note()).to.equal('0 counts from ¹²⁸I decays in the last 120 s; t₀ now (the last source stopped; free neutrons were still in flight 30 s later).'); // prettier-ignore
      await leave();
      removeGeiger();
      clearParticles();
      forgetDecaySpeed();
      SimState.currentIgnition = null;
    }
  });
});
