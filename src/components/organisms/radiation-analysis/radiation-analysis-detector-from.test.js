/**
 * The Detector_Plot's counts-from choice (subatomic-expansion task 15.6; Req 53.1–53.3; design
 * Component 28, OD31), with the real toolbar and the page's `analysis` binding, at 1024 × 768
 * and 768 × 1024. Each synthetic Radiation_Delivery is counted by the page's Geiger_Counter
 * (`countGeiger`) and then taken by the store (`notifyTrackDelivery`), the page's order, so
 * every hit arrives before its link. Each second holds β tracks across the detector from ¹²⁸I
 * decays (falling as ¹²⁸I at neutron_activation's clock), from free-neutron decays (3 a
 * second), from no event (2 a second, as a beam's) and one γ ray:
 * - the choice is a 44 px native select defaulting to the curve's nuclide, "¹²⁸I decays";
 * - it counts the ¹²⁸I hits alone, so R₀ is ¹²⁸I's and the later bins follow the curve; the
 *   note, the label, the legend and the canvas name say what is counted;
 * - All hits counts every hit; picking ¹n as the curve's nuclide counts ¹n's decays;
 * - a link that arrives a delivery after its hit still counts the hit in its own second.
 * **Validates: Requirements 53.1, 53.2, 53.3**
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifySnapshot, notifyTrackDelivery } from '#sim/snapshotTick.js';
import { choose, forgetDecaySpeed } from '#sim/decaySpeedState.js';
import { DECAY_COLUMNS, DECAY_STRIDE } from '#sim/simCoreDecayCmds.js';
import { TRACK_FLAG, TRACK_KIND_SHIFT } from '#sim/simProtocolTracks.js';
import { anchorMean, countAt, curveRate } from '#sim/radiationDetector.js';
import { detectorOf } from '#sim/radiationDetectorCounts.js';
import { countGeiger, placeGeiger, removeGeiger } from '#pages/sandbox/sandboxFieldRadiationGeiger.js'; // prettier-ignore
import { sessionOf } from './radiationAnalysisSession.js';
import { REDRAW_MS } from './radiationAnalysisModes.js';
import { $, TABLETS, box, content, delivery, item, leave, page, settle, styles } from './radiationAnalysisTestKit.js'; // prettier-ignore

const BOX = [1000, 1000, 400];
const E = 1 << TRACK_KIND_SHIFT;
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
async function at(/** @type {number} */ frame) {
  SimState.simFrame = frame;
  notifySnapshot();
  await wait(REDRAW_MS + 30);
  await settle();
}
/** A Decay_Event of (z0, n0) emitting the particle `id`. */
function decayRow(/** @type {number} */ z0, /** @type {number} */ n0, /** @type {number} */ id) {
  const row = Array(DECAY_STRIDE).fill(0);
  // `parent` stands in for the Full_Tier row, one per nuclide, as the Parent_Table keys it.
  for (const [k, x] of Object.entries({ z0, n0, parent: 1000 * z0 + n0, mode: 1, n_particles: 1, first_particle: id, parent_particle: -1 })) row[DECAY_COLUMNS.indexOf(k)] = x; // prettier-ignore
  return row;
}
/**
 * A delivery at `frame`: an electron track across the detector per id of `tracks` (born with
 * it), the decays `[z0, n0, id]` and `rays` γ rays across it.
 */
function radiation(
  /** @type {number} */ frame,
  /** @type {number[]} */ tracks,
  /** @type {number[][]} */ decays,
  rays = 0,
) {
  const verts = tracks.flatMap((id) => [id, 0, 500, 0, 300, E | TRACK_FLAG.START, id, 1000, 500, 0, 300, E | TRACK_FLAG.END]); // prettier-ignore
  const ray = Array.from({ length: rays }, () => [0, 500, 0, 1000, 500, 0, 4.4e5, 1]).flat();
  return { ...delivery(tracks.map((id) => [id, 1, 300]), frame), trackVerts: Float64Array.from(verts), nTrackVerts: verts.length / 6, photonRays: Float64Array.from(ray), nPhotonRays: rays, decayEvents: Float64Array.from(decays.flatMap(([z, n, id]) => decayRow(z, n, id))), nDecay: decays.length }; // prettier-ignore
}
/** The page's order: the counter first, then the store. */
const deliver = (/** @type {any} */ d) => (countGeiger(d), notifyTrackDelivery(d));
/** ¹²⁸I's counts in second k: 40 /s at t₀, halving every 5 s. */
const count = (/** @type {number} */ k) => Math.round(40 * 2 ** (-k / 5) * (1 - 2 ** (-1 / 5)) * (5 / Math.LN2)); // prettier-ignore
const view = () => /** @type {any} */ (sessionOf(content())?.views.get('detector'));
const note = () => $('[data-ra-detector-note]').textContent?.trim();
const label = () => $('[data-ra-curve-label]').textContent?.trim();
const pickIn = (/** @type {string} */ sel, /** @type {string} */ value) => {
  const s = /** @type {HTMLSelectElement} */ ($(sel));
  s.value = value;
  s.dispatchEvent(new Event('change', { bubbles: true }));
  return settle();
};

describe('Radiation_Analysis Detector_Plot counts from', () => {
  before(styles);
  beforeEach(() => {
    Object.assign(SimState, { subatomic: true, simFrame: 0, activeExperiment: 'neutron_activation', atoms: [] }); // prettier-ignore
    bridge.lastEpoch = 1;
    bridge.client = /** @type {any} */ ({ epoch: () => 1, request: async (/** @type {string} */ t, /** @type {any} */ a) => (t === 'decayScale' ? { ok: true, scale: a.scale } : {}) }); // prettier-ignore
  });
  afterEach(async () => {
    removeGeiger();
    forgetDecaySpeed();
    Object.assign(SimState, { simFrame: 0, activeExperiment: null });
    Object.assign(bridge, { lastEpoch: -1, client: null });
    await leave();
  });

  it('counts the curve’s nuclide’s decays by default, every hit, or another nuclide, at both tablet viewports', async function () {
    this.timeout(30000);
    for (const [w, h] of TABLETS) {
      SimState.simFrame = 0;
      await choose('scene');
      const { root } = await page(w, h);
      item(root, 'analysis').click();
      await settle();
      /** @type {HTMLElement} */ (content().querySelector('[data-ra-tab="detector"]')).click();
      placeGeiger({ x: 500, y: 500, z: 0 }, BOX);
      await at(0);
      const from = /** @type {HTMLSelectElement} */ ($('[data-ra-from]'));
      from.scrollIntoView({ block: 'nearest' });
      const r = box(from);
      expect([r.width >= 44, r.height >= 44, r.left >= 0 && r.right <= innerWidth, from.value], `${w}×${h}`).to.deep.equal([true, true, true, 'nuclide']); // prettier-ignore
      let id = 1000;
      const ids = (/** @type {number} */ n) => Array.from({ length: n }, () => id++);
      for (let k = 0; k < 20; k++) {
        const [i, n, u] = [ids(count(k)), ids(3), ids(2)];
        deliver(radiation(60 * k + 30, [...i, ...n, ...u], [...i.map((x) => [53, 75, x]), ...n.map((x) => [0, 1, x])], 1)); // prettier-ignore
      }
      // Second 20: the tracks first, their births and decays a delivery later (a late link).
      const late = ids(2);
      deliver({ ...radiation(60 * 20 + 10, late, []), births: new Float64Array(0), nBirths: 0 });
      await at(60 * 20 + 20); // a tick finds no link yet
      expect(view().counts.held.filter((/** @type {any} */ x) => late.includes(x.id)).length, 'held').to.equal(2); // prettier-ignore
      deliver({ ...radiation(60 * 20 + 40, [], late.map((x) => [53, 75, x])), births: Float64Array.from(late.flatMap((x) => [x, 1, 300, 0, 0, 0])), nBirths: 2 }); // prettier-ignore
      await at(60 * 22);
      const d = detectorOf(view().counts, '53:75');
      expect([view().view.counted, ...[0, 5, 19, 20].map((b) => countAt(d, b))]).to.deep.equal(['53:75', count(0), count(5), count(19), 2]); // prettier-ignore
      const c = view().view.curve;
      expect([c.t0, Math.abs(c.r0 - 40) < 1.5], 'R₀ is ¹²⁸I’s').to.deep.equal([0, true]);
      for (let k = 5; k < 20; k++) expect(Math.abs(curveRate(c, 60 * k + 30) - count(k)), `second ${k}`).to.be.below(1.5); // prettier-ignore
      const total = Array.from({ length: 20 }, (_, k) => count(k)).reduce((a, n) => a + n, 2);
      expect(note()).to.equal(`${total} counts from ¹²⁸I decays in the last 120 s; t₀ 22 s ago (the plot opened).`); // prettier-ignore
      expect(label()).to.match(/ Counting ¹²⁸I decays only: a hit counts when its particle came from a ¹²⁸I decay; γ rays have no track and count only under All hits\. illustrative$/); // prettier-ignore
      expect($('[data-ra-detector-canvas]').getAttribute('aria-label')).to.match(/^Detector count rate of ¹²⁸I decays over the last 120 s, up to \d+ per second, with the ¹²⁸I curve, T 5\.0 s$/); // prettier-ignore
      expect([...from.options].map((o) => o.textContent)).to.deep.equal([
        '¹²⁸I decays',
        'All hits',
      ]);
      await pickIn('[data-ra-from]', 'all');
      expect([view().view.counted, view().view.curve.r0 > 44, note()]).to.deep.equal(['all', true, `${total + 20 * 6} counts in the last 120 s; t₀ 22 s ago (the plot opened).`]); // prettier-ignore
      expect(label()).to.match(/ Counting every hit\. illustrative$/);
      await pickIn('[data-ra-from]', 'nuclide');
      await pickIn('[data-ra-nuclide]', '0:1');
      expect([view().view.counted, [...from.options].map((o) => o.textContent)[0], anchorMean(detectorOf(view().counts, '0:1'))]).to.deep.equal(['0:1', '¹n decays', 3]); // prettier-ignore
      expect(note()).to.equal('60 counts from ¹n decays in the last 120 s; t₀ 22 s ago (the plot opened).'); // prettier-ignore
      await leave();
      removeGeiger();
      forgetDecaySpeed();
    }
  });
});
