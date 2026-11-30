/**
 * Browser integration test for the KernelConfig_Preset selector (Req 9.2):
 * with the real Sim_Worker, <physics-controls> offers every preset of
 * `wasm_list_configs`, in kernel order, including every preset added by
 * realism-expansion. Loads the real kernel, so it lives in its own file
 * (like `lab-drawer.test.js`) and the component tests stay Wasm-free.
 */
import { expect } from '@open-wc/testing';
import { initWasm, wasmReady, wasmControls } from '#sim/wasmBridge.js';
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
    expect(names).to.deep.equal(kernelList);
    for (const n of NEW_PRESETS) expect(names, n).to.include(n);
    expect(el.querySelector('select[name="config"]').disabled).to.equal(false);
  });
});
