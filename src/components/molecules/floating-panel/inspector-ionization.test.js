/**
 * Browser tests for the Inspector's ionization line (subatomic-expansion
 * task 3.17; Req 30.4–30.8): on the shipped #panelInspector markup, the line
 * under the p⁺ n⁰ e⁻ buttons names what − e and + e book from the
 * Ionization_Table, the Illustrative_Marker shows for a theoretical value and
 * a Slater estimate, and a refused + e on nitrogen explains `unboundAnion`.
 * Snapshot buffers of the current layout (version 3 since task 15.23, with
 * the Bath_Target in `H.BATH_T`) are built by hand and mirrored as the page
 * does; a stand-in Sim_Worker client answers the `tickle`.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { H, HEADER_LEN, OBS_LEN, ATOM_STRIDE, COMP_STRIDE, VERSION } from '#sim/simProtocol.js';
import { COMP_FLAG as F, decodeSnapshot, snapshotLen } from '#sim/simProtocol.js';
import { stepPhysicsWasm } from '#sim/wasmBridgeMirror.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { renderSelectionInspector } from '#sim/inspectorPanel.js';
import { bindCompButtons, refreshCompButtons } from '#sim/inspectorCompButtons.js';
import { loadStyles, settle } from './floatingPanelTestKit.js';

/** id → [kernel element index, kernel mass, composition record]. */
const ATOMS = {
  1: [0, 1.008, [1, 0, 1, 0, F.NATURAL]], // H
  2: [2, 14.007, [7, 7, 7, 0, F.NATURAL]], // N
  3: [5, 22.99, [11, 12, 10, 1, F.NATURAL]], // Na⁺
  4: [20, 294.214, [118, 176, 118, 0, F.UNSUPPORTED | F.RADIOACTIVE]], // ²⁹⁴Og
  5: [9, 35.45, [17, 18, 18, -1, F.NATURAL]], // Cl⁻
};
const KEYS = [
  'atoms',
  'bonds',
  'selectedMoleculeIds',
  'selectedAtomId',
  'paused',
  'subatomic',
  'bathTemp',
  'kernelBathTemp',
];
const $ = (id) => document.getElementById(id);
const text = (id) => $(id).textContent.trim();
const shown = (id) => $(id).getClientRects().length > 0;
let panel;
let saved;
/** @type {any} */
let current = null;
let reply = 'ok';

function publish() {
  const ids = Object.keys(ATOMS).map(Number);
  const f = new Float64Array(snapshotLen(ids.length, 0, 0, 0));
  Object.assign(f, { [H.SEQ]: 1, [H.N_ATOMS]: ids.length, [H.VERSION]: VERSION, [H.SUBATOMIC]: 1 });
  Object.assign(f, { [H.BOX_W]: 2000, [H.BOX_H]: 1200, [H.BATH_T]: 298 });
  ids.forEach((id, k) => {
    const [el, mass, comp] = ATOMS[id];
    f.set([id, el, mass, comp[3], 0, 0, 0, 0, 0, 0, NaN], HEADER_LEN + OBS_LEN + k * ATOM_STRIDE);
    f.set(comp, HEADER_LEN + OBS_LEN + ids.length * ATOM_STRIDE + k * COMP_STRIDE);
  });
  current = decodeSnapshot(f);
  stepPhysicsWasm();
}
function inspect(id) {
  SimState.selectedMoleculeIds = new Set();
  SimState.selectedAtomId = id;
  renderSelectionInspector(true);
  refreshCompButtons(panel);
}

before(async () => {
  saved = { sim: Object.fromEntries(KEYS.map((k) => [k, SimState[k]])), bridge: { ...bridge } };
  localStorage.removeItem('ui.panel.inspector');
  await loadStyles(['../../../styles/inspector-comp.css']);
  const html = await (await fetch('/src/index.html')).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  panel = document.importNode(doc.getElementById('panelInspector'), true);
  panel.style.cssText = 'position:fixed;left:0;top:0;width:384px';
  document.body.append(panel);
  panel.state = 'window';
  await settle();
  const tickle = () => Promise.resolve(reply);
  Object.assign(bridge, { ready: true, client: { latest: () => current, pause() {}, tickle } });
  bindCompButtons(panel);
  publish();
});
after(() => {
  panel.remove();
  Object.assign(SimState, saved.sim);
  Object.assign(bridge, saved.bridge);
  localStorage.removeItem('ui.panel.inspector');
});

describe('Inspector ionization line', () => {
  it('names what − e and + e book, with the marker for a calculated or estimated value', () => {
    const want = {
      1: ['next ionization 13.60 eV · electron affinity 0.7542 eV', true],
      2: ['next ionization 14.53 eV · no bound anion', false],
      3: ['next ionization 47.29 eV', false],
      4: ['next ionization ≈ 20.7 eV · electron affinity 0.095 eV', true],
      5: ['electron affinity 3.613 eV', false],
    };
    for (const [id, [line, tag]] of Object.entries(want)) {
      inspect(Number(id));
      expect([text('inspIonization'), shown('inspIonTag')], `atom ${id}`).to.deep.equal([
        line,
        tag,
      ]);
    }
    inspect(4);
    expect($('inspIonTag').getAttribute('title')).to.match(/Slater’s rules/);
    expect($('inspIonization').getAttribute('title')).to.match(/^− e costs about 20\.66 eV/);
    inspect(3);
    expect($('inspIonization').getAttribute('title')).to.match(/\+ e releases 5\.13907696 eV/);
  });

  it('explains a refused + e on nitrogen', async () => {
    inspect(2);
    reply = 'unboundAnion';
    panel.querySelector('[data-comp-op="+e"]').click();
    await settle();
    expect(text('inspCompWhy')).to.equal('N⁻ is unbound: nitrogen doesn’t hold an extra electron');
  });

  it('shows the capture cross section with its scale and marker, and the proton’s barrier (tasks 3.23, 3.24)', async () => {
    const rows = { '17:18': [43.6, 'ng'], '7:7': [1.91, 'np'] };
    const info = (scale, z, n) => {
      const [sigma, channel] = rows[`${z}:${n}`] ?? [];
      return { scale, captured: scale > 1 ? 3 : 0, row: sigma ? { sigma, channel, limit: false } : null, last: null };
    };
    let scale = 5e6;
    bridge.client.request = (type, a) => Promise.resolve(type === 'captureInfo' ? info(scale, a.z, a.n) : []);
    SimState.bathTemp = 298;
    inspect(5);
    await settle();
    inspect(5);
    expect([text('inspCapture'), shown('inspCaptureTag')]).to.deep.equal(['n capture: σ 43.6 b × 5×10⁶ · 3 captures', true]);
    expect($('inspCaptureTag').getAttribute('title')).to.match(/cross-section scale/);
    // Task 3.24: the proton's Coulomb barrier on ³⁵Cl and its ratio to the bath's kT.
    expect([text('inspBarrier'), shown('inspBarrierTag')]).to.deep.equal(['Coulomb barrier for a proton: 4.78 MeV ≈ 1.9×10⁸ kT', true]);
    expect($('inspBarrier').getAttribute('title')).to.match(/kT = 0\.0257 eV at the bath’s 298 K/);
    expect($('inspBarrierTag').getAttribute('title')).to.match(/no proton tunnels/);
    scale = 1;
    inspect(2);
    await settle();
    inspect(2);
    expect([text('inspCapture'), shown('inspCaptureTag')]).to.deep.equal(['absorbs neutrons by (n,p), not simulated yet', false]);
    delete bridge.client.request;
  }); // prettier-ignore
});
