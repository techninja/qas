/**
 * Browser integration test for the lab drawer (Req 13.3): pressing Stage on
 * a catalog card loads that experiment by id through the real Wasm kernel
 * (`sim/experimentLibrary.js` → `loadClassicExperiment(id)` → `wasm_load_scene`).
 *
 * The lab drawer has no injection point for `wasmLoadScene`, so this test
 * loads the real kernel; it lives in its own file so the component tests
 * stay Wasm-free.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { initWasm, wasmReady, wasmObs } from '#sim/wasmBridge.js';
import { bindLabDrawer } from '#sim/experimentLibrary.js';
import { loadedSceneId } from '#sim/experiments.js';
import { getExperiment } from '#data/experimentCatalog.js';
import { PHASE_A_EXPERIMENTS } from '#data/experimentCatalogPhaseA.js';

const ID = 'h2_f2';
/** Small Phase A scene loaded by id (Req 9.1). */
const PHASE_A_ID = 'ozone';

async function until(pred, ms = 5000) {
  const t0 = performance.now();
  while (!pred()) {
    if (performance.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('lab drawer', () => {
  let root;

  before(async () => {
    await initWasm();
    expect(wasmReady()).to.equal(true);
  });

  beforeEach(() => {
    root = document.createElement('div');
    root.innerHTML = `
      <button id="btnToggleLab">🧪 Lab ▾</button>
      <div id="labDrawer" class="hidden">
        <input id="labSearch" />
        <div id="labTagBar"></div>
        <div id="labCardList"></div>
      </div>`;
    document.body.appendChild(root);
    bindLabDrawer();
  });

  afterEach(() => root.remove());

  it('loads the experiment by catalog id when Stage is pressed', async () => {
    expect(getExperiment(ID)).to.exist;
    document.getElementById('btnToggleLab').click();
    const drawer = document.getElementById('labDrawer');
    expect(drawer.classList.contains('hidden')).to.equal(false);

    const stage = drawer.querySelector(`.lab-stage-btn[data-lab-key="${ID}"]`);
    expect(stage, 'stage button for id').to.exist;
    stage.click();

    await until(() => loadedSceneId() === ID);
    expect(SimState.activeExperiment).to.equal(ID);
    expect(SimState.activeExperimentSpec.id).to.equal(ID);
    expect(SimState.atoms.length).to.be.greaterThan(0);
    expect(wasmObs()).to.not.equal(null);
    expect(drawer.classList.contains('hidden')).to.equal(true);
  });
  it('lists every Phase A experiment with a Stage button', () => {
    document.getElementById('btnToggleLab').click();
    const drawer = document.getElementById('labDrawer');
    const missing = PHASE_A_EXPERIMENTS.map((e) => e.id).filter(
      (id) => !drawer.querySelector(`.lab-stage-btn[data-lab-key="${id}"]`),
    );
    expect(missing).to.deep.equal([]);
    for (const e of PHASE_A_EXPERIMENTS.filter((x) => x.trigger)) {
      expect(drawer.querySelector(`.lab-trigger-btn[data-lab-trigger="${e.id}"]`), e.id).to.exist;
    }
  });
  it(`loads the Phase A ${PHASE_A_ID} scene by id through the Sim_Worker`, async () => {
    document.getElementById('btnToggleLab').click();
    const drawer = document.getElementById('labDrawer');
    drawer.querySelector(`.lab-stage-btn[data-lab-key="${PHASE_A_ID}"]`).click();
    await until(() => loadedSceneId() === PHASE_A_ID, 10000);
    expect(SimState.activeExperiment).to.equal(PHASE_A_ID);
    expect(SimState.activeExperimentSpec.expected_products).to.deep.equal(
      getExperiment(PHASE_A_ID).expected_products,
    );
    // ozone: 64 O₂ → 128 O atoms (catalog desc).
    expect(SimState.atoms.length).to.equal(128);
    expect(wasmObs()).to.not.equal(null);
  });
});
