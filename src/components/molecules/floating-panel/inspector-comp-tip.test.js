/**
 * Browser tests for the long-press tooltips of the Inspector's composition
 * section (subatomic-expansion checkpoint 12; Req 32.4, 26.12). The shipped
 * #panelInspector markup is mounted, an atom carries a Snapshot composition
 * as the mirror leaves it, and a stand-in Sim_Worker client records the
 * `tickle` requests. A press held `TIP_MS` on +p shows the teaching note and
 * sends nothing; a tap sends one tickle; a long press on the stability badge
 * shows the branch percentages; the ±e buttons have no tooltip, so a long
 * press on them still presses; and a press outside the section hides it.
 */
import { expect } from '@open-wc/testing';
import { sendMouse, setViewport } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { COMP_FLAG as F } from '#sim/simProtocol.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { renderSelectionInspector } from '#sim/inspectorPanel.js';
import { bindCompButtons, refreshCompButtons } from '#sim/inspectorCompButtons.js';
import { TIP_MS } from '#utils/longPressTip.js';
import { loadStyles, settle } from './floatingPanelTestKit.js';

const KEYS = ['atoms', 'bonds', 'selectedMoleculeIds', 'selectedAtomId', 'subatomic', 'paused'];
const $ = (id) => document.getElementById(id);
const btn = (op) => panel.querySelector(`[data-comp-op="${op}"]`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Show atom 1 with composition `[z, n, ne, flags]` in the Inspector, layer on. */
function inspect([z, n, ne, flags]) {
  const comp = { z, n, ne, net: z - ne, flags };
  SimState.atoms = [{ id: 1, symbol: 'H', mass: z + n, charge: z - ne, x: 0, y: 0, comp }];
  Object.assign(SimState, { bonds: [], selectedMoleculeIds: new Set(), selectedAtomId: 1 });
  SimState.subatomic = true;
  renderSelectionInspector(true);
  refreshCompButtons(panel);
}
/** Press `el` with the pointer for `ms`, at its centre. */
async function press(el, ms) {
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  await sendMouse({ type: 'move', position: [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] }); // prettier-ignore
  await sendMouse({ type: 'down' });
  await wait(ms);
  await sendMouse({ type: 'up' });
  await settle();
}

/** @type {[number, string][]} */
let calls = [];
let panel;
let saved;
let stop;
before(async () => {
  saved = { sim: Object.fromEntries(KEYS.map((k) => [k, SimState[k]])), bridge: { ...bridge } };
  localStorage.removeItem('ui.panel.inspector');
  await setViewport({ width: 1024, height: 1400 }); // the whole section on screen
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
  const tickle = (id, op) => (calls.push([id, op]), Promise.resolve('ok'));
  Object.assign(bridge, { ready: true, client: { latest: () => null, pause() {}, tickle } });
  stop = bindCompButtons(panel);
});
after(() => {
  stop?.();
  panel.remove();
  Object.assign(SimState, saved.sim);
  Object.assign(bridge, saved.bridge);
  localStorage.removeItem('ui.panel.inspector');
});
beforeEach(() => {
  calls = [];
  SimState.paused = false;
});

describe('Inspector composition long-press tooltips', () => {
  it('a long press on +p shows the teaching note and sends nothing; a tap sends', async () => {
    inspect([1, 2, 1, F.RADIOACTIVE]); // ³H
    const tip = $('inspCompTip');
    expect([tip.getAttribute('role'), tip.hidden]).to.deep.equal(['tooltip', true]);
    await press(btn('+p'), TIP_MS + 150);
    expect(calls, 'a long press fires nothing').to.deep.equal([]);
    expect(tip.hidden).to.equal(false);
    expect(tip.textContent).to.equal(btn('+p').getAttribute('title'));
    expect(tip.textContent).to.match(/^These buttons place or remove the nucleon directly/);
    expect(tip.textContent).to.match(/about 0\.49 MeV for ³H/);
    const [t, s] = [tip.getBoundingClientRect(), $('inspComp').getBoundingClientRect()];
    expect([t.left >= s.left, t.right <= s.right], 'inside the section').to.deep.equal([true, true]); // prettier-ignore
    await wait(200);
    expect(tip.hidden, 'it stays after the release').to.equal(false);
    await press(btn('+p'), 30);
    expect([calls, tip.hidden], 'a tap fires; the tooltip went').to.deep.equal([[[1, '+p']], true]); // prettier-ignore
    calls = [];
    await press(btn('-n'), TIP_MS + 150);
    expect([calls, tip.textContent], '−n too').to.deep.equal([[], btn('-n').getAttribute('title')]); // prettier-ignore
  });

  it('a long press on the stability badge shows the branch percentages', async () => {
    inspect([11, 13, 11, F.RADIOACTIVE | F.ISOMER]); // ²⁴ᵐNa
    const tip = $('inspCompTip');
    await press($('inspStability'), TIP_MS + 150);
    expect(tip.hidden).to.equal(false);
    expect(tip.textContent).to.match(/IT \(γ\) 99\.9\d? %, β⁻ 0\.05 %/);
    await sendMouse({ type: 'click', position: [900, 40] });
    await settle();
    expect(tip.hidden, 'a press outside the section hides it').to.equal(true);
  });

  it('the ±e buttons have no tooltip, so a long press on them still presses', async () => {
    inspect([8, 8, 8, F.NATURAL]);
    await press(btn('+e'), TIP_MS + 150);
    expect([calls, $('inspCompTip').hidden]).to.deep.equal([[[1, '+e']], true]);
  });
});
