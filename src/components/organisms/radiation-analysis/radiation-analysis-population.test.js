/**
 * Browser examples for the Nuclide_Population mode in beam_target
 * (subatomic-expansion task 15.16; Req 59.1–59.3; Component 31, OD37):
 * Snapshot compositions become nuclide lines, the rate-shaping quantities
 * carry the Illustrative_Marker, and hiding the tab disposes its ring so no
 * hidden Snapshot accumulates.
 * **Validates: Requirements 59.1, 59.2, 59.3**
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { forgetDecaySpeed } from '#sim/decaySpeedState.js';
import { notifySnapshot } from '#sim/snapshotTick.js';
import { sessionOf } from './radiationAnalysisSession.js';
import { REDRAW_MS } from './radiationAnalysisModes.js';
import { $, TABLETS, box, content, item, leave, page, settle, styles } from './radiationAnalysisTestKit.js'; // prettier-ignore

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const drawn = async () => {
  await wait(REDRAW_MS + 30);
  await settle();
};
const populationTab = () =>
  /** @type {HTMLElement} */ (content().querySelector('[data-ra-tab="population"]'));
const energyTab = () =>
  /** @type {HTMLElement} */ (content().querySelector('[data-ra-tab="energy"]'));
const view = () => /** @type {any} */ (sessionOf(content())?.views.get('population'));
const snapshot = (frame, comps) => ({
  epoch: 1,
  frame,
  subatomic: true,
  nAtoms: comps.length,
  comp: Float64Array.from(comps.flatMap(([z, n]) => [z, n, z, 0, 0])),
});
const send = (frame, comps) => {
  Object.assign(bridge, { lastEpoch: 1 });
  SimState.simFrame = frame;
  notifySnapshot(/** @type {any} */ (snapshot(frame, comps)));
};

const legend = () => [...content().querySelectorAll('[data-ra-population-legend] li')].map((li) => li.textContent?.trim()); // prettier-ignore

describe('Radiation_Analysis Nuclide_Population', () => {
  before(styles);
  beforeEach(() => {
    forgetDecaySpeed();
    Object.assign(SimState, { subatomic: true, simFrame: 0, activeExperiment: 'beam_target' });
  });
  afterEach(async () => {
    Object.assign(bridge, { lastEpoch: -1 });
    Object.assign(SimState, { simFrame: 0, activeExperiment: null });
    await leave();
  });

  it('plots what beam_target makes, marks illustrative rates, and owns no hidden buffer', async function () {
    this.timeout(20000);
    for (const [w, h] of TABLETS) {
      const { root } = await page(w, h);
      item(root, 'analysis').click();
      await settle();
      populationTab().click();
      await drawn();
      expect(view()?.population.ring, `${w}×${h}: allocated only on mount`).to.be.an('array');

      send(0, [
        [53, 74],
        [53, 74],
      ]); // two ¹²⁷I targets
      send(15, [
        [53, 74],
        [53, 75],
      ]); // one neutron capture made ¹²⁸I
      send(30, [
        [53, 75],
        [54, 74],
      ]); // β⁻ made ¹²⁸Xe
      await drawn();

      const canvas = /** @type {HTMLCanvasElement} */ ($('[data-ra-population-canvas]'));
      expect([Math.round(box(canvas).width) > 250, Math.round(box(canvas).height)], `${w}×${h}: chart`).to.deep.equal([true, 180]); // prettier-ignore
      expect(canvas.getAttribute('aria-label')).to.equal('Nuclide population over 3 samples: ¹²⁷I 0, ¹²⁸I 1, ¹²⁸Xe 1'); // prettier-ignore
      expect(legend()).to.deep.equal(['¹²⁷I · now 0 · peak 2', '¹²⁸I · now 1 · peak 1', '¹²⁸Xe · now 1 · peak 1']); // prettier-ignore
      expect($('[data-ra-population-note]').textContent).to.equal('2 atoms in 2 nuclides; 3 samples shown.'); // prettier-ignore
      const marker = $('[data-ra-population-marker]');
      expect(marker.textContent).to.contain(
        'cross sections ×10⁸ · decay clock Auto · illustrative',
      );
      expect(marker.querySelector('.illustrative-tag')?.getAttribute('aria-label')).to.match(/^illustrative: /); // prettier-ignore

      const old = view();
      energyTab().click();
      await settle();
      expect([sessionOf(content())?.views.has('population'), old.population.ring], `${w}×${h}: hidden`).to.deep.equal([false, null]); // prettier-ignore
      send(45, [
        [54, 74],
        [54, 74],
      ]); // must not enter a hidden series
      populationTab().click();
      await drawn();
      expect($('[data-ra-population-note]').textContent).to.equal('Waiting for the first sampled Snapshot.'); // prettier-ignore
      send(60, [
        [54, 74],
        [54, 74],
      ]);
      await drawn();
      expect([view().population.size, legend()]).to.deep.equal([1, ['¹²⁸Xe · now 2 · peak 2']]);
      await leave();
    }
  });
});
