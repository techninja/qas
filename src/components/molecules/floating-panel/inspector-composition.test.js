/**
 * Browser tests for the Inspector's composition section (subatomic-expansion
 * task 1.13; Req 5.3, 5.4, 5.5, 23.4). The shipped #panelInspector markup is
 * mounted; Snapshot buffers (layout version 3 since task 15.23, and one of
 * version 1) are built by hand, decoded, and mirrored by
 * `stepPhysicsWasm` as the page does, and a stand-in Sim_Worker client
 * records the `tickle` requests and answers them.
 */
import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { H, OBS_LEN, ATOM_STRIDE, COMP_STRIDE, VERSION, headerLen } from '#sim/simProtocol.js';
import { COMP_FLAG as F, decodeSnapshot, snapshotLen } from '#sim/simProtocol.js';
import { stepPhysicsWasm } from '#sim/wasmBridgeMirror.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { renderSelectionInspector } from '#sim/inspectorPanel.js';
import { bindCompButtons, refreshCompButtons, QUEUED_PAUSED } from '#sim/inspectorCompButtons.js';
import { LAYER_OFF_WHY, UNSUPPORTED_TEXT } from '#sim/inspectorComp.js';
import { loadStyles, settle } from './floatingPanelTestKit.js';

const N = F.NATURAL;
/** id → [kernel element index, kernel mass, composition record]. */
const ATOMS = {
  1: [0, 1.008, [1, 0, 1, 0, N]], // H, natural
  2: [0, 2.0141, [1, 1, 1, 0, 0]], // ²H, explicit
  3: [5, 22.99, [11, 12, 10, 1, N]], // Na⁺, natural
  4: [1, 14.0032, [6, 8, 6, 0, F.RADIOACTIVE]], // ¹⁴C
  5: [5, 23.991, [11, 13, 11, 0, F.RADIOACTIVE | F.ISOMER]], // ²⁴ᵐNa
  6: [20, 205.973, [82, 124, 80, 2, F.UNSUPPORTED]], // ²⁰⁶Pb²⁺, Unsupported_Element
  7: [3, 15.999, [8, 8, 8, 0, N]], // O, natural
  8: [0, 3.016, [1, 2, 1, 0, F.RADIOACTIVE]], // ³H
};
const NAMES = {
  '-p': 'Remove a proton',
  '+p': 'Add a proton',
  '-n': 'Remove a neutron',
  '+n': 'Add a neutron',
  '-e': 'Remove an electron',
  '+e': 'Add an electron',
};
const KEYS = ['atoms', 'bonds', 'selectedMoleculeIds', 'selectedAtomId', 'paused', 'subatomic', 'kernelBathTemp']; // prettier-ignore

const $ = (id) => document.getElementById(id);
const text = (id) => $(id).textContent.trim();
const shown = (id) => $(id).getClientRects().length > 0;
const btn = (op) => panel.querySelector(`[data-comp-op="${op}"]`);
/** @type {any} */
let current = null;
let seq = 0;
/** Mirror a Snapshot (layout `version`) of `atoms` (default all) with the layer `on`, as the page does. */
function publish({ on = true, atoms = ATOMS, version = VERSION } = {}) {
  const ids = Object.keys(atoms).map(Number);
  const f = new Float64Array(snapshotLen(ids.length, 0, 0, 0));
  const at = headerLen(version) + OBS_LEN; // the atom records (v3: after the 25-float header)
  Object.assign(f, { [H.SEQ]: ++seq, [H.N_ATOMS]: ids.length, [H.VERSION]: version });
  Object.assign(f, { [H.SUBATOMIC]: on ? 1 : 0, [H.BOX_W]: 2000, [H.BOX_H]: 1200 });
  if (version >= 3) f[H.BATH_T] = 298;
  ids.forEach((id, k) => {
    const [el, mass, comp] = atoms[id];
    f.set([id, el, mass, comp[3], 0, 0, 0, 0, 0, 0, NaN], at + k * ATOM_STRIDE);
    f.set(comp, at + ids.length * ATOM_STRIDE + k * COMP_STRIDE);
  });
  current = decodeSnapshot(f);
  stepPhysicsWasm();
}
/** Select atom `id` and render the Inspector and the buttons. */
function inspect(id) {
  SimState.selectedMoleculeIds = new Set();
  SimState.selectedAtomId = id;
  renderSelectionInspector(true);
  refreshCompButtons(panel);
}
const row = () =>
  ['inspNuclide', 'inspProtonCount', 'inspNeutronCount', 'inspElectronCount'].map(text);

/** @type {[number, string][]} */
let calls = [];
/** The `why` flag of each request. @type {any[]} */
const whys = [];
/** @type {any} */
let reply = 'ok';
/** The `breakups` read's answer (task 3.19) and the requests. @type {any[]} */
let breakups = [];
const requests = [];
let panel;
let saved;
before(async () => {
  saved = { sim: Object.fromEntries(KEYS.map((k) => [k, SimState[k]])), bridge: { ...bridge } };
  localStorage.removeItem('ui.panel.inspector');
  await loadStyles(['../../../styles/inspector-comp.css']);
  const html = await (await fetch('/src/index.html')).text();
  const shipped = new DOMParser()
    .parseFromString(html, 'text/html')
    .getElementById('panelInspector');
  panel = document.importNode(shipped, true);
  panel.style.cssText = 'position:fixed;left:0;top:0;width:384px';
  document.body.append(panel);
  panel.state = 'window';
  await settle();
  const tickle = (id, op, why) => (calls.push([id, op]), whys.push(why), Promise.resolve(reply));
  const request = (...a) => (requests.push(a), Promise.resolve(breakups));
  Object.assign(bridge, {
    ready: true,
    client: { latest: () => current, pause() {}, tickle, request },
  });
  bindCompButtons(panel);
});
after(() => {
  panel.remove();
  Object.assign(SimState, saved.sim);
  Object.assign(bridge, saved.bridge);
  localStorage.removeItem('ui.panel.inspector');
});
beforeEach(() => {
  calls = [];
  reply = 'ok';
  breakups = [];
  SimState.paused = false;
});

describe('Inspector composition', () => {
  it('shows p, n, e, the nuclide, net charge and stability from the Snapshot', () => {
    publish();
    const want = {
      1: [['H (natural)', '1', '0', '1'], 'net 0', 'stable'],
      2: [['²H', '1', '1', '1'], 'net 0', 'stable'],
      3: [['Na (natural)', '11', '12', '10'], 'net +1', 'stable'],
      4: [['¹⁴C', '6', '8', '6'], 'net 0', 'radioactive · β⁻ · t½ 5.70 ky'],
      5: [['²⁴ᵐNa', '11', '13', '11'], 'net 0', 'radioactive · IT (γ) · t½ 20.18 ms'],
      6: [['²⁰⁶Pb', '82', '124', '80'], 'net +2', 'stable'],
      7: [['O (natural)', '8', '8', '8'], 'net 0', 'stable'],
      8: [['³H', '1', '2', '1'], 'net 0', 'radioactive · β⁻ · t½ 12.32 y'],
    };
    for (const [id, [r, net, stability]] of Object.entries(want)) {
      inspect(Number(id));
      expect([row(), text('inspNetCharge'), text('inspStability')], `atom ${id}`).to.deep.equal([
        r,
        net,
        stability,
      ]);
      expect(shown('inspUnsupported'), `atom ${id} label`).to.equal(id === '6');
    }
    inspect(6);
    expect(text('inspUnsupported')).to.equal(UNSUPPORTED_TEXT);
    expect($('inspUnsupported').getAttribute('title')).to.match(/Lennard-Jones/);
    expect([text('inspMassSup'), text('inspSymbol'), text('inspChargeBadge')]).to.deep.equal([
      '206',
      'Pb',
      'q = +2',
    ]);
    inspect(2);
    expect([text('inspSymbol'), text('inspName'), text('inspMassVal')]).to.deep.equal([
      'D',
      'Deuterium (²D)',
      '2.014 u',
    ]);
    inspect(4);
    expect($('inspStability').dataset.tone).to.equal('radioactive');
  });

  it('marks illustrative quantities: a transition-metal cation’s shells', () => {
    publish({
      atoms: { 9: [13, 55.845, [26, 30, 24, 2, N]], 10: [13, 55.845, [26, 30, 26, 0, N]] },
    });
    inspect(9);
    expect([text('inspConfig'), shown('inspConfigTag')]).to.deep.equal([
      '[Ar] 3d⁴ 4s² · χ = 1.83',
      true,
    ]);
    expect($('inspConfigTag').getAttribute('title')).to.match(/illustrative/);
    inspect(10);
    expect(shown('inspConfigTag'), 'neutral Fe is exact').to.equal(false);
  });

  it('has six 44 px buttons with accessible names', () => {
    publish();
    inspect(7);
    const buttons = [...panel.querySelectorAll('[data-comp-op]')];
    expect(buttons.map((b) => [b.dataset.compOp, b.getAttribute('aria-label')])).to.deep.equal(
      Object.entries(NAMES),
    );
    for (const b of buttons) {
      const r = b.getBoundingClientRect();
      expect([r.width >= 44, r.height >= 44], b.dataset.compOp).to.deep.equal([true, true]);
      expect(b.getAttribute('aria-disabled')).to.equal('false');
    }
  });

  it('gives the ±p and ±n buttons the teaching tooltip (task 11.4, Req 32.4)', () => {
    publish();
    inspect(8);
    for (const op of ['-p', '+p', '-n', '+n']) {
      const title = btn(op).getAttribute('title');
      expect(title, op).to.match(/^These buttons place or remove the nucleon directly/);
      expect(title, op).to.match(/Coulomb barrier, about 0\.49 MeV for ³H/);
    }
    expect([btn('-e').getAttribute('title'), btn('+e').getAttribute('title')]).to.deep.equal([
      null,
      null,
    ]);
    publish({ on: false });
    inspect(8);
    expect(btn('+p').getAttribute('title'), 'disabled: the reason').to.equal(LAYER_OFF_WHY);
  });

  it('sends exactly one tickle with the right op per press, and changes nothing on the page', async () => {
    publish();
    inspect(7);
    const before = JSON.stringify(SimState.atoms.find((a) => a.id === 7));
    for (const op of Object.keys(NAMES)) {
      calls = [];
      btn(op).click();
      await settle();
      expect(calls, op).to.deep.equal([[7, op]]);
    }
    expect(JSON.stringify(SimState.atoms.find((a) => a.id === 7))).to.equal(before);
    btn('+e').focus();
    calls = [];
    await sendKeys({ press: 'Enter' });
    await settle();
    expect(calls, 'keyboard').to.deep.equal([[7, '+e']]);
    SimState.paused = true;
    btn('+n').click();
    await settle();
    expect(text('inspCompWhy')).to.equal(QUEUED_PAUSED);
  });

  it('shows a breakup as decay events, a rejection’s reason, and the change in the next Snapshot', async () => {
    publish();
    inspect(8);
    // Task 3.19: ³H + n is queued; the `why` reply has the kernel's hint of ⁴H and the
    // frame, and the `breakups` read one frame later has the step ⁴H → ³H + n.
    const hint = { z: 1, n: 3, listed: [0, 6], bound: [0, 2], nearest: 2, sheds: 1 };
    reply = { result: 'ok', hint, frame: 41 };
    breakups = [{ z0: 1, n0: 3, z1: 1, n1: 2, mode: 'n', qKev: 1600, illustrative: false }];
    btn('+n').click();
    await settle();
    expect(whys.at(-1), 'the Inspector asks why').to.equal(true);
    // The last `breakups` read (the capture line asks `captureInfo` too, task 3.23).
    const reads = requests.filter((r) => r[0] === 'breakups');
    expect(reads.at(-1)).to.deep.equal(['breakups', { id: 8 }, { atFrame: 42 }]);
    const shed =
      '⁴H → ³H + n. ⁴H is unbound: beyond the neutron drip line it sheds a neutron at once';
    expect(text('inspCompWhy')).to.equal(shed);
    refreshCompButtons(panel);
    expect(text('inspCompWhy'), 'kept: the atom is ³H again').to.equal(shed);
    reply = 'zAboveMax';
    btn('+p').click();
    await settle();
    expect(text('inspCompWhy')).to.equal('No element beyond oganesson (Z = 118) is known');
    reply = 'ok';
    inspect(1);
    btn('+n').click();
    await settle();
    expect(calls.at(-1)).to.deep.equal([1, '+n']);
    expect(row()[0], 'unchanged until the Snapshot').to.equal('H (natural)');
    publish({ atoms: { ...ATOMS, 1: [0, 2.0141, [1, 1, 1, 0, 0]] } });
    renderSelectionInspector();
    refreshCompButtons(panel);
    expect([row(), text('inspCompWhy')]).to.deep.equal([['²H', '1', '1', '1'], '']);
  });

  it('with the layer off, keeps the composition but disables the buttons and says why', async () => {
    publish({ on: false });
    inspect(7);
    expect(row()).to.deep.equal(['O (natural)', '8', '8', '8']);
    const buttons = [...panel.querySelectorAll('[data-comp-op]')];
    expect(buttons.map((b) => b.getAttribute('aria-disabled'))).to.deep.equal(
      Array(6).fill('true'),
    );
    expect(
      buttons.every((b) => b.tabIndex === 0 && !b.disabled),
      'focusable',
    ).to.equal(true);
    btn('+p').click();
    await settle();
    expect([calls, text('inspCompWhy')]).to.deep.equal([[], LAYER_OFF_WHY]);
    btn('-e').focus();
    await sendKeys({ press: ' ' });
    await settle();
    expect(calls, 'no key press sends').to.deep.equal([]);
    publish({ version: 1 });
    inspect(7);
    expect(row(), 'a v1 Snapshot carries no composition').to.deep.equal(['—', '—', '—', '—']);
    expect(btn('+p').getAttribute('aria-disabled')).to.equal('true');
    publish();
    inspect(7);
    expect(btn('+p').getAttribute('aria-disabled')).to.equal('false');
    inspect(null);
    expect(btn('+p').getAttribute('aria-disabled'), 'an empty Selection').to.equal('true');
  });
});
