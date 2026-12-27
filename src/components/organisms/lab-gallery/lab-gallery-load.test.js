/**
 * Lab_Gallery load path (Req 14.4, 14.5): tapping a card loads that
 * experiment by Scene_Catalog id through the real Wasm kernel
 * (`lab-gallery` → `loadClassicExperiment(id)` → `wasm_load_scene`) and
 * closes the gallery; Trigger also arms the scene's ignition. Replaces the
 * former lab-drawer.test.js. Loads the real kernel, so it lives in its own
 * file and lab-gallery.test.js stays Wasm-free.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { initWasm, wasmReady, wasmObs } from '#sim/wasmBridge.js';
import { loadedSceneId } from '#sim/experiments.js';
import { getExperiment } from '#data/experimentCatalog.js';
import { PHASE_A_EXPERIMENTS } from '#data/experimentCatalogPhaseA.js';
import { LAB_OPENER, bindLabGallery } from '#sim/labGalleryBind.js';

const ID = 'h2_f2';
/** Small Phase A scene loaded by id (Req 9.1). */
const PHASE_A_ID = 'ozone';
const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

async function until(pred, ms = 5000) {
  const t0 = performance.now();
  while (!pred()) {
    if (performance.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('lab-gallery load', () => {
  let root, el, opener;

  /** Open the gallery and tap `selector` on the card for `id`. */
  async function tap(id, selector = '.lab-card-stage') {
    opener.click();
    await frame();
    expect(el.open).to.equal(true);
    const attr = selector === '.lab-card-stage' ? 'data-lab-key' : 'data-lab-trigger';
    el.querySelector(`${selector}[${attr}="${id}"]`).click();
  }

  before(async () => {
    await initWasm();
    expect(wasmReady()).to.equal(true);
  });

  beforeEach(async () => {
    root = document.createElement('main');
    root.innerHTML =
      '<button data-toolbar-item="lab" type="button">Lab</button><lab-gallery id="labGallery"></lab-gallery>';
    document.body.appendChild(root);
    [el, opener] = [root.querySelector('lab-gallery'), root.querySelector(LAB_OPENER)];
    bindLabGallery();
    await frame();
  });

  afterEach(() => root.remove());

  it('loads the experiment by catalog id when its card is tapped, and closes', async () => {
    expect(getExperiment(ID)).to.exist;
    await tap(ID);
    await frame();
    expect(el.open).to.equal(false);
    expect(opener.getAttribute('aria-expanded')).to.equal('false');
    await until(() => loadedSceneId() === ID);
    expect(SimState.activeExperiment).to.equal(ID);
    expect(SimState.activeExperimentSpec.id).to.equal(ID);
    expect(SimState.atoms.length).to.be.greaterThan(0);
    expect(SimState.pendingIgnition).to.equal(null);
    expect(wasmObs()).to.not.equal(null);
  });

  it('lists every Phase A experiment with a Stage button and Trigger where it has one', () => {
    el.showValidation = true;
    return frame().then(() => {
      const missing = PHASE_A_EXPERIMENTS.map((e) => e.id).filter(
        (id) => !el.querySelector(`.lab-card-stage[data-lab-key="${id}"]`),
      );
      expect(missing).to.deep.equal([]);
      for (const e of PHASE_A_EXPERIMENTS.filter((x) => x.trigger)) {
        expect(el.querySelector(`.lab-card-trigger[data-lab-trigger="${e.id}"]`), e.id).to.exist;
      }
    });
  });

  it(`loads the Phase A ${PHASE_A_ID} scene by id through the Sim_Worker`, async () => {
    await tap(PHASE_A_ID);
    await until(() => loadedSceneId() === PHASE_A_ID, 10000);
    expect(SimState.activeExperiment).to.equal(PHASE_A_ID);
    expect(SimState.activeExperimentSpec.expected_products).to.deep.equal(
      getExperiment(PHASE_A_ID).expected_products,
    );
    // ozone: 64 O₂ → 128 O atoms (catalog desc).
    expect(SimState.atoms.length).to.equal(128);
    expect(wasmObs()).to.not.equal(null);
  });

  it('Trigger loads the scene with its spark armed', async () => {
    await tap('knallgas', '.lab-card-trigger');
    await until(() => loadedSceneId() === 'knallgas', 10000);
    expect(el.open).to.equal(false);
    expect(SimState.activeExperiment).to.equal('knallgas');
    expect(SimState.pendingIgnition?.type).to.equal('spark');
  });
});
