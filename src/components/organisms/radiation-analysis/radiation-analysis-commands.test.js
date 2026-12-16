/**
 * The Radiation_Analysis sends no Command but the Decay_Speed_Control's
 * `decayScale` (subatomic-expansion task 13.17; Req 44.6, 42.1, 42.2;
 * design D27), on the real Wasm kernel through the Sim_Worker, at 1024 ×
 * 768 and 768 × 1024: in tritium_decay (layer on, its own Decay_Clock) the
 * panel opens, every tab is tried, Freeze and each window are pressed, the
 * Decay_Speed_Control in its header chooses ×1, and the panel closes. The
 * worker's event log then holds exactly one new Command, that `decayScale`,
 * and the only thing asked of the client was that choice (the boot's
 * Auto_Clock loop, bound as on the page, may read `decayInfo` meanwhile).
 * **Validates: Requirements 44.6, 42.1, 42.2**
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { initWasm, stepPhysicsWasm, wasmLoadScene, wasmReady } from '#sim/wasmBridge.js';
import { wasmSetPaused } from '#sim/wasmBridgeCommands.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { bindDecaySpeed, speedView } from '#sim/decaySpeedState.js';
import { $, TABLETS, content, item, leave, page, panel, settle, styles } from './radiationAnalysisTestKit.js'; // prettier-ignore

/**
 * The reads the page's own loops ask while a Snapshot arrives, not the panel:
 * the boot's Auto_Clock loop (`bindDecaySpeed`) asks `decayInfo`.
 */
const LOOP_READS = ['decayInfo'];
/** @type {() => void} */
let unbind;
/** The worker's logged Commands (`eventLog`), as `type` or `type scale`. */
const logged = async () =>
  (await bridge.client.request('eventLog')).map((/** @type {any} */ e) =>
    e.cmd.type === 'decayScale' ? `decayScale ${e.cmd.scale}` : e.cmd.type,
  );
/** Mirror Snapshots until `ok()`. */
async function until(/** @type {() => boolean} */ ok, ms = 20000) {
  const t0 = performance.now();
  while (!ok()) {
    if (performance.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 16));
    stepPhysicsWasm();
  }
}

describe('Radiation_Analysis Commands', () => {
  before(async () => {
    await styles();
    await initWasm();
    expect(wasmReady()).to.equal(true);
    unbind = bindDecaySpeed(); // as the sandbox boot does: the one Auto_Clock loop
  });
  after(() => {
    unbind();
    wasmSetPaused(false);
    SimState.activeExperiment = null;
  });
  afterEach(leave);

  it('sends only the Decay_Speed_Control’s decayScale, at both tablet viewports', async function () {
    this.timeout(60000);
    for (const [w, h] of TABLETS) {
      wasmSetPaused(false);
      SimState.activeExperiment = 'tritium_decay';
      expect(await wasmLoadScene('tritium_decay')).to.not.equal(null);
      wasmSetPaused(true);
      const scene = () => speedView().mode === 'scene' && speedView().factor === 4.32e20;
      await until(() => SimState.subatomic === true && scene());
      const { root } = await page(w, h);
      const before = await logged();
      const client = /** @type {any} */ (bridge.client);
      const sent = /** @type {string[]} */ ([]);
      const [send, request] = [client.send, client.request];
      const note = (/** @type {string} */ type) => LOOP_READS.includes(type) || sent.push(type);
      client.send = (/** @type {string} */ type, ...a) => (note(type), send.call(client, type, ...a)); // prettier-ignore
      client.request = (/** @type {string} */ type, ...a) => (note(type), request.call(client, type, ...a)); // prettier-ignore
      try {
        item(root, 'analysis').click();
        await settle();
        for (const t of content().querySelectorAll('[role=tab]')) {
          /** @type {HTMLElement} */ (t).click();
          await settle();
        }
        $('[data-ra-freeze]').click();
        for (const b of content().querySelectorAll('[data-ra-window]')) /** @type {HTMLElement} */ (b).click(); // prettier-ignore
        $('[data-ra-freeze]').click();
        await settle();
        expect(sent, `${w}×${h}: the controls send nothing`).to.deep.equal([]);
        const speed = $('[data-ra-speed] .decay-speed-btn');
        expect(speed.textContent?.replace(' ▾', '').trim()).to.equal('Decay · Scene ×4.3×10²⁰');
        speed.click();
        await settle();
        const x1 = [...content().querySelectorAll('[role=menuitemradio]')].find((b) => b.textContent === '×1'); // prettier-ignore
        /** @type {HTMLElement} */ (x1).click();
        await until(() => speedView().factor === 1);
        item(root, 'analysis').click();
        await settle();
        expect(panel()).to.equal(null);
      } finally {
        [client.send, client.request] = [send, request];
      }
      expect(sent, 'the one request: the decay speed choice').to.deep.equal(['decayScale']);
      const after = await logged();
      expect(after.slice(0, before.length)).to.deep.equal(before);
      expect(after.slice(before.length), `${w}×${h}`).to.deep.equal(['decayScale 1']);
      await leave();
    }
  });
});
