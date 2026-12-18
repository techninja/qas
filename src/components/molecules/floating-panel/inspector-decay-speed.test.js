/**
 * The Decay_Speed_Control in the Inspector's composition section
 * (subatomic-expansion task 13.5; Req 42.1, 42.2, 42.7, 42.8; design
 * Component 24, OD19), on the real Wasm kernel through the Sim_Worker with
 * the shipped #panelInspector markup:
 * - at 1024 × 768 and 768 × 1024 the menu opens from a 44 px button with
 *   the five presets and Auto, every entry a 44 px target on screen, Auto
 *   checked in atom_builder, and Escape closes it;
 * - in atom_builder, once the ³H has decayed under Auto's held 4.3×10²¹, a
 *   ²⁹⁴Og placed by Z sends its 7.8×10⁹ before the placement (task 15.1),
 *   so it decays at that steady factor; Auto then retargets along the chain
 *   (²⁹⁰Lv, ²⁸⁶Fl) and keeps the last factor once only ²⁸²Cn is left;
 * - tritium_decay loads on "Scene", ×1 sends 1, and "Scene" restores
 *   4.32×10²⁰, with the stability line following the factor.
 * **Validates: Requirements 42.1, 42.2, 42.3, 42.5, 42.7, 42.8, 49.1, 49.2, 49.4**
 */
import { expect } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { initWasm, stepPhysicsWasm, wasmLoadScene, wasmReady } from '#sim/wasmBridge.js';
import { wasmAddAtomZ, wasmSetPaused } from '#sim/wasmBridgeCommands.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { fullTierStatus } from '#sim/nuclideFull.js';
import { renderSelectionInspector } from '#sim/inspectorPanel.js';
import { bindDecaySpeed, speedView } from '#sim/decaySpeedState.js';
import { loadStyles, settle } from './floatingPanelTestKit.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const control = () => /** @type {HTMLElement} */ (panel.querySelector('.decay-speed'));
const button = () => /** @type {HTMLElement} */ (control().querySelector('.decay-speed-btn'));
const items = () => /** @type {HTMLElement[]} */ ([...control().querySelectorAll('[role=menuitemradio]')]); // prettier-ignore
const label = () => button().textContent?.replace(' ▾', '').trim();
const note = () => control().querySelector('.decay-speed-text')?.textContent;
const tagShown = () => !(/** @type {HTMLElement} */ (control().querySelector('.illustrative-tag')).hidden); // prettier-ignore
/** @type {HTMLElement} */
let panel;
/** @type {() => void} */
let unbind;

/** Mirror Snapshots, as the page's frames do, until `ok()` or `ms` pass. */
async function until(/** @type {() => boolean} */ ok, ms = 20000) {
  const t0 = performance.now();
  while (!ok()) {
    if (performance.now() - t0 > ms) throw new Error(`timed out: ${label()} | ${note()}`);
    await new Promise((r) => setTimeout(r, 16));
    stepPhysicsWasm();
  }
}
/**
 * Load `id` as `loadClassicExperiment` does (the scene named first) and show
 * atom `pick`; `pause` stops the worker before Auto's first Command lands,
 * so no atom decays while a test reads the note.
 */
async function load(
  /** @type {string} */ id,
  pick = (/** @type {any} */ a) => a.comp?.z === 11,
  pause = false,
) {
  // prettier-ignore
  wasmSetPaused(false);
  SimState.activeExperiment = id;
  expect(await wasmLoadScene(id)).to.not.equal(null);
  if (pause) wasmSetPaused(true);
  await until(() => speedView().factor !== null && SimState.subatomic === true);
  SimState.selectedMoleculeIds = new Set();
  SimState.selectedAtomId = SimState.atoms.find(pick)?.id ?? null;
  renderSelectionInspector(true);
  await settle();
}
/** Open the menu and pick the entry reading `text`. */
async function pick(/** @type {string} */ text) {
  button().click();
  await settle();
  const item = items().find((b) => b.textContent === text);
  expect(item, text).to.not.equal(undefined);
  /** @type {HTMLElement} */ (item).click();
  await settle();
}
/** The worker's `decayScale` and `addAtom` entries: [frame, type, scale or Z]. */
const placeLog = async () =>
  (await bridge.client.request('eventLog'))
    .filter((/** @type {any} */ e) => ['decayScale', 'addAtom'].includes(e.cmd.type))
    .map((/** @type {any} */ e) => [e.frame, e.cmd.type, e.cmd.scale ?? e.cmd.protons]);
const decayLog = async () =>
  (await placeLog()).filter(([, type]) => type === 'decayScale').map(([, , scale]) => scale);

before(async () => {
  await initWasm();
  expect(wasmReady()).to.equal(true);
  await loadStyles(['../../../styles/inspector-comp.css', '../../../styles/decay-speed.css']);
  const html = await (await fetch('/src/index.html')).text();
  const shipped = new DOMParser().parseFromString(html, 'text/html').getElementById('panelInspector'); // prettier-ignore
  panel = /** @type {HTMLElement} */ (document.importNode(/** @type {Node} */ (shipped), true));
  panel.style.cssText = 'position:fixed;left:0;top:0;width:384px';
  document.body.append(panel);
  /** @type {any} */ (panel).state = 'window';
  unbind = bindDecaySpeed();
});
after(() => {
  unbind();
  panel.remove();
  wasmSetPaused(false);
  SimState.activeExperiment = null;
});

describe('Decay_Speed_Control in the Inspector', () => {
  it('opens a menu of 44 px choices at 1024 × 768 and 768 × 1024, Auto checked in atom_builder', async function () {
    this.timeout(60000);
    for (const [w, h] of [
      [1024, 768],
      [768, 1024],
    ]) {
      await setViewport({ width: w, height: h });
      await load('atom_builder', undefined, true);
      await until(() => label() === 'Decay · Auto ×4.3×10²¹'); // ³H's Auto_Clock
      expect(control().hidden, `${w}×${h}`).to.equal(false);
      expect(button().getBoundingClientRect().height).to.be.at.least(44);
      expect(control().parentElement).to.equal($('inspComp'));
      button().click();
      await settle();
      expect(button().getAttribute('aria-expanded')).to.equal('true');
      expect(items().map((b) => b.textContent)).to.deep.equal(['×1', '×10⁶', '×10¹²', '×10¹⁸', '×10²⁴', 'Auto']); // prettier-ignore
      const checked = items().filter((b) => b.getAttribute('aria-checked') === 'true');
      expect(checked.map((b) => b.textContent)).to.deep.equal(['Auto']);
      expect(document.activeElement).to.equal(checked[0]);
      const p = $('inspComp').getBoundingClientRect(); // the section the menu sits in
      for (const b of items()) {
        b.scrollIntoView({ block: 'nearest' });
        const r = b.getBoundingClientRect();
        expect([r.width >= 44, r.height >= 44], `${b.textContent} at ${w}×${h}`).to.deep.equal([true, true]); // prettier-ignore
        const where = `${b.textContent} [${r.left}, ${r.right}] in [${p.left}, ${p.right}] at ${w}×${h}`;
        expect(r.left >= p.left && r.right <= Math.min(p.right, w), where).to.equal(true);
        expect(r.top >= 0 && r.bottom <= h, `${b.textContent} on screen`).to.equal(true);
      }
      await sendKeys({ press: 'Escape' });
      await settle();
      expect([items()[0].closest('[role=menu]')?.hidden, document.activeElement]).to.deep.equal([true, button()]); // prettier-ignore
      expect([note()?.startsWith('shortest: ³H, t½ 12.32 y · shown ≈ 1 s'), tagShown()]).to.deep.equal([true, true]); // prettier-ignore
    }
  });

  it('sends a placed ²⁹⁴Og’s Auto_Clock first, then retargets along its chain and keeps the factor on ²⁸²Cn', async function () {
    this.timeout(120000);
    await setViewport({ width: 1024, height: 768 });
    await load('atom_builder');
    await until(() => label() === 'Decay · Auto ×4.3×10²¹');
    // The ³H decays within seconds at its own clock; Auto then keeps 4.3×10²¹ (Req 42.5).
    await until(() => !SimState.atoms.some((a) => a.comp?.z === 1 && a.comp?.n === 2), 40000);
    await until(() => fullTierStatus() === 'ready'); // Auto fetched the page data (Req 49.2)
    const placed = await wasmAddAtomZ({ id: SimState.nextId++, x: 1000, y: 600, protons: 118, neutrons: 176 }); // prettier-ignore
    expect(placed?.code).to.equal(0);
    await until(() => speedView().factor === 1.4e12 && speedView().shortest === null, 75000);
    const log = await placeLog();
    const at = log.findIndex(([, type]) => type === 'addAtom');
    // ²⁹⁴Og's clock is logged before its placement, at a frame no later (Req 49.1, 49.5).
    expect(log.slice(0, at + 1).map(([, t, v]) => [t, v])).to.deep.equal([['decayScale', 4.3e21], ['decayScale', 7.8e9], ['addAtom', 118]]); // prettier-ignore
    expect(log[at - 1][0] <= log[at][0], `frames ${log[at - 1][0]}, ${log[at][0]}`).to.equal(true);
    // After it only Auto's retargets: ²⁹⁰Lv's, unless it decayed before a read, then ²⁸⁶Fl's.
    const after = JSON.stringify(log.slice(at + 1).map(([, , v]) => v));
    expect(after, after).to.be.oneOf([JSON.stringify([1e11, 1.4e12]), JSON.stringify([1.4e12])]);
    const settled = await decayLog();
    await until(() => false, 1500).catch(() => {}); // 1.5 s with only ²⁸²Cn
    expect(await decayLog()).to.deep.equal(settled);
    expect([label(), note(), tagShown()]).to.deep.equal(['Decay · Auto ×1.4×10¹²', 'no decaying nuclide here', true]); // prettier-ignore
  });

  it('loads tritium_decay on Scene, and Scene restores its factor after ×1', async function () {
    this.timeout(60000);
    await load('tritium_decay', (a) => a.comp?.z === 1 && a.comp?.n === 2, true); // no ³H decays here
    const stability = () => $('inspStability').textContent ?? '';
    await until(() => stability().includes('clock'));
    expect([label(), stability()]).to.deep.equal(['Decay · Scene ×4.3×10²⁰', 'radioactive · β⁻ · t½ 12.32 y · shown ≈ 10 s (clock ×4.3×10²⁰)']); // prettier-ignore
    button().click();
    await settle();
    expect(items().at(-1)?.textContent).to.equal('Scene ×4.3×10²⁰');
    expect(items().at(-1)?.getAttribute('aria-checked')).to.equal('true');
    await sendKeys({ press: 'Escape' });
    await pick('×1');
    await until(() => speedView().factor === 1 && !stability().includes('clock'));
    expect([(await bridge.client.request('decayInfo')).scale, label(), tagShown()]).to.deep.equal([1, 'Decay ×1', false]); // prettier-ignore
    await pick('Scene ×4.3×10²⁰');
    await until(() => stability().endsWith('(clock ×4.3×10²⁰)'));
    expect([(await bridge.client.request('decayInfo')).scale, label()]).to.deep.equal([4.32e20, 'Decay · Scene ×4.3×10²⁰']); // prettier-ignore
    expect(await decayLog()).to.deep.equal(
      [1, 4.32e20],
      'one Command per choice, none at the load',
    );
    wasmSetPaused(false);
  });
});
