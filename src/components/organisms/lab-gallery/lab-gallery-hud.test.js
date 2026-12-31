/**
 * Experiment state across scene loads (Req 13.4): product rows always belong
 * to the loaded scene; the staged badge follows the scene (task 3.16).
 * Tests via SimState and experimentState — the old #expGuideHud DOM is retired.
 * Real Wasm kernel.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { initWasm, wasmReady } from '#sim/wasmBridge.js';
import { loadClassicExperiment } from '#sim/experiments.js';
import { checkAndRunActivatedReactions } from '#sim/reactionRules.js';
import { currentEntry } from '#sim/experimentState.js';

/** Load `id` while the watcher polls, as the animation loop does. */
async function loadPolling(id) {
  const load = loadClassicExperiment(id);
  checkAndRunActivatedReactions(true);
  await load;
  checkAndRunActivatedReactions(true);
}

describe('experiment state across scene loads', () => {
  before(async () => {
    await initWasm();
    expect(wasmReady()).to.equal(true);
  });

  afterEach(() => {
    SimState.activeExperiment = null;
  });

  it('clears product rows when the next scene loads', async () => {
    await loadPolling('knallgas_3d');
    expect(SimState.experimentProducts?.some((p) => p.formula?.includes('H2O'))).to.equal(true);
    await loadPolling('atom_builder');
    expect(SimState.activeExperiment).to.equal('atom_builder');
    expect(SimState.experimentProducts).to.deep.equal([]);
  });

  it('badges a decay or activation scene correctly (task 3.16)', async () => {
    const seen = [];
    for (const id of ['tritium_decay', 'neutron_activation', 'knallgas_3d']) {
      await loadPolling(id);
      seen.push(currentEntry().badge);
    }
    expect(seen[0]).to.include('Radioactive');
    expect(seen[1]).to.include('Neutron');
    expect(seen[2]).to.include('Needs');
  });

  it("shows the new scene's expected products from count 0", async () => {
    await loadPolling('atom_builder');
    await loadPolling('knallgas_3d');
    expect(SimState.activeExperimentSpec.id).to.equal('knallgas_3d');
    expect(SimState.experimentProducts?.length).to.equal(2);
    expect(SimState.experimentProducts?.every((p) => p.count === 0)).to.equal(true);
  });
});
