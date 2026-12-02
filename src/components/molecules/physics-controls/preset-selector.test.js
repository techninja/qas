/**
 * Browser integration test for the KernelConfig_Preset selector (Req 9.2):
 * with the real Sim_Worker, <physics-controls> offers every preset of
 * `wasm_list_configs` (`baseline` first and unlabelled, the others grouped as
 * experimental or diagnostic in kernel order), including every preset added by
 * realism-expansion. Loads the real kernel, so it lives in its own file
 * (like `lab-gallery-load.test.js`) and the component tests stay Wasm-free.
 */
import { expect } from '@open-wc/testing';
import { initWasm, wasmReady, wasmControls } from '#sim/wasmBridge.js';
import { presetCategory } from '#sim/presetCategories.js';
import './physics-controls.js';

/** Phase B presets of realism-expansion that the selector must list. */
const NEW_PRESETS = [
  'g15-lj', 'g17-excl', 'g18-cells', 'g19-bo-dyn', 'coul-dsf', 'dsf-long', 'coul-ewald',
  'qeq-dsf', 'qeq-ewald', 'qeq-dsf-sub1', 'sqe-dsf', 'sqe-ewald', 'sqe-dsf-sub1',
  'eeqbc-dsf', 'eeqbc-ewald', 'uff-geometric-g15', 'polar-1', 'leps-smooth',
  'hb-intermol', 'hb-intermol-lj', 'baseline-pre-hb',
]; // prettier-ignore

async function until(pred, ms = 5000) {
  const t0 = performance.now();
  while (!pred()) {
    if (performance.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('preset selector', () => {
  let el;
  before(async () => {
    await initWasm();
    expect(wasmReady()).to.equal(true);
  });
  afterEach(() => el?.remove());

  it('lists every wasm_list_configs preset, the new ones included', async () => {
    const kernelList = wasmControls().listConfigs();
    expect(kernelList.length).to.be.greaterThan(NEW_PRESETS.length);
    el = document.createElement('physics-controls');
    document.body.appendChild(el);
    const options = () => [...el.querySelectorAll('select[name="config"] option')];
    await until(() => options().length === kernelList.length);
    const names = options().map((o) => o.value);
    // Same presets as the kernel; `baseline` first, then the groups in kernel order.
    expect([...names].sort()).to.deep.equal([...kernelList].sort());
    expect(names[0]).to.equal('baseline');
    for (const n of NEW_PRESETS) expect(names, n).to.include(n);
    expect(el.querySelector('select[name="config"]').disabled).to.equal(false);
  });
  it('labels every preset but baseline as experimental or diagnostic', async () => {
    const kernelList = wasmControls().listConfigs();
    el = document.createElement('physics-controls');
    document.body.appendChild(el);
    const select = () => el.querySelector('select[name="config"]');
    await until(() => select()?.querySelectorAll('option').length === kernelList.length);
    const baseline = select().querySelector('option[value="baseline"]');
    expect(baseline.parentElement, 'baseline stays unlabelled').to.equal(select());
    const groups = [...select().querySelectorAll('optgroup')];
    expect(groups.map((g) => g.label)).to.deep.equal(['Experimental', 'Diagnostic']);
    for (const g of groups)
      for (const o of g.querySelectorAll('option'))
        expect(presetCategory(o.value), o.value).to.equal(g.label.toLowerCase());
    expect(groups[1].querySelector('option[value="legacy-40a8639"]')).to.not.equal(null);
    expect(groups[0].querySelector('option[value="leps-cons"]')).to.not.equal(null);
  });
});
