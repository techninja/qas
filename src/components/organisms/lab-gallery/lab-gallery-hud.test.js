/**
 * Experiment_HUD across scene loads (Req 13.4): the product rows always
 * belong to the scene that is loaded. The reaction watcher polls every
 * animation frame, also while `loadClassicExperiment` awaits the kernel, so
 * these tests poll it during the load the same way. Before the fix, Atom
 * Builder loaded after knallgas_3d kept "H2O 0/32". The staged badge follows
 * the scene (subatomic task 3.16, `experimentBadge.js`). Real Wasm kernel.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { initWasm, wasmReady } from '#sim/wasmBridge.js';
import { loadClassicExperiment } from '#sim/experiments.js';
import { checkAndRunActivatedReactions } from '#sim/reactionRules.js';

const HUD =
  '<div id="expGuideHud" class="hidden"><span id="expTitleHud"></span>' +
  '<span id="expStateBadge"></span><span id="expStatusDot"></span><p id="expPromptHud"></p></div>';

/** Product row texts in the HUD, without the "Highest verdict" summary. */
const rowTexts = () =>
  [...document.querySelectorAll('#expProductsHud > div:not(:last-child)')].map(
    (d) => d.textContent,
  );

/** Load `id` while the watcher polls, as the animation loop does. */
async function loadPolling(id) {
  const load = loadClassicExperiment(id);
  checkAndRunActivatedReactions(true);
  await load;
  checkAndRunActivatedReactions(true);
}

describe('experiment HUD across scene loads', () => {
  let root;

  before(async () => {
    await initWasm();
    expect(wasmReady()).to.equal(true);
  });

  beforeEach(() => {
    root = document.createElement('main');
    root.innerHTML = HUD;
    document.body.appendChild(root);
  });

  afterEach(() => {
    root.remove();
    SimState.activeExperiment = null;
  });

  it("drops the previous scene's product rows when the next scene loads", async () => {
    await loadPolling('knallgas_3d');
    expect(rowTexts().some((t) => t.includes('H2O'))).to.equal(true);
    await loadPolling('atom_builder');
    expect(SimState.activeExperiment).to.equal('atom_builder');
    expect(SimState.experimentProducts).to.deep.equal([]);
    expect(rowTexts()).to.deep.equal([]);
    expect(document.getElementById('expProductsHud').classList.contains('hidden')).to.equal(true);
    expect(document.getElementById('expTitleHud').textContent).to.contain('Atom Builder');
  });

  it('badges a decay or activation scene for what it does, not "Needs Eₐ" (task 3.16)', async () => {
    const badge = () => document.getElementById('expStateBadge');
    const seen = [];
    for (const id of ['tritium_decay', 'neutron_activation', 'knallgas_3d']) {
      await loadPolling(id);
      seen.push([badge().textContent, badge().className.includes('text-amber-300')]);
    }
    expect(seen).to.deep.equal([
      ['Radioactive · decays on its own', false],
      ['Neutron activation', false],
      ['Metastable · Needs Eₐ', true],
    ]);
  });

  it("shows the new scene's expected products from count 0", async () => {
    await loadPolling('atom_builder');
    await loadPolling('knallgas_3d');
    expect(SimState.activeExperimentSpec.id).to.equal('knallgas_3d');
    const rows = rowTexts();
    expect(rows.length).to.equal(2);
    expect(rows.every((t) => t.includes('H2O  0/'))).to.equal(true);
  });
});
