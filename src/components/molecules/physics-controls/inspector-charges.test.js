/**
 * Browser tests for the Inspector charge fields (Req 9.3, 9.4, 9.7): the
 * selected atom's partial charge and Formal_Charge and its molecule's net
 * charge and |μ| in debye, from the snapshot mirror in SimState. The last
 * test runs `mol_h2o` under `sqe-dsf` through the real Sim_Worker.
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { renderAtomCharges } from '#sim/inspectorAtom.js';
import { renderMoleculeCharges } from '#sim/inspectorMolecule.js';
import { E_PM_PER_DEBYE } from '#sim/moleculeCharge.js';
import {
  initWasm,
  wasmReady,
  wasmControls,
  wasmLoadScene,
  stepPhysicsWasm,
} from '#sim/wasmBridge.js';

const IDS = ['inspPartialQ', 'inspFormalQ', 'inspMolCharge', 'inspMolDipole'];
const KEYS = ['atoms', 'bonds', 'selectedAtomId', 'domainW', 'domainH', 'domainDepth'];
const text = (id) => document.getElementById(id).textContent;
const render = () => (renderAtomCharges(), renderMoleculeCharges());

/** Point-charge water (q_H = 0.33 e, 96 pm, 104.5°) plus a lone Na⁺. */
function scene() {
  const h = (52.25 * Math.PI) / 180;
  const atom = (id, symbol, x, y, q, formal) => ({ id, symbol, x, y, z: 0, qPartial: q, formal });
  SimState.atoms = [
    atom(1, 'O', 500, 500, -0.66, 0),
    atom(2, 'H', 500 + 96 * Math.sin(h), 500 + 96 * Math.cos(h), 0.33, 0),
    atom(3, 'H', 500 - 96 * Math.sin(h), 500 + 96 * Math.cos(h), 0.33, 0),
    atom(4, 'Na', 1500, 500, 1, 1),
  ];
  SimState.bonds = [
    { a: 1, b: 2 },
    { a: 1, b: 3 },
  ];
  [SimState.domainW, SimState.domainH, SimState.domainDepth] = [2000, 2000, 2000];
}

describe('inspector charges', () => {
  let root;
  let saved;
  beforeEach(() => {
    saved = Object.fromEntries(KEYS.map((k) => [k, SimState[k]]));
    root = document.createElement('div');
    root.innerHTML = IDS.map((id) => `<span id="${id}"></span>`).join('');
    document.body.appendChild(root);
    scene();
  });
  afterEach(() => {
    root.remove();
    Object.assign(SimState, saved);
  });

  it('shows the selected atom partial charge and Formal_Charge (Req 9.3)', () => {
    SimState.selectedAtomId = 1;
    render();
    expect(text('inspPartialQ')).to.equal('−0.660 e');
    expect(text('inspFormalQ')).to.equal('0');
    SimState.selectedAtomId = 4;
    render();
    expect(text('inspPartialQ')).to.equal('+1.000 e');
    expect(text('inspFormalQ')).to.equal('+1');
  });

  it('shows "pending" while the snapshot Formal_Charge is NaN', () => {
    SimState.atoms[0].formal = NaN;
    SimState.selectedAtomId = 1;
    render();
    expect(text('inspFormalQ')).to.equal('pending');
  });

  it('shows the molecule net charge and |μ| in debye (Req 9.4)', () => {
    SimState.selectedAtomId = 2;
    render();
    const want = (2 * 0.33 * 96 * Math.cos((52.25 * Math.PI) / 180)) / E_PM_PER_DEBYE;
    expect(text('inspMolCharge')).to.equal('0.00 e');
    expect(text('inspMolDipole')).to.equal(`${want.toFixed(2)} D`);
    SimState.selectedAtomId = 4;
    render();
    expect(text('inspMolCharge')).to.equal('+1.00 e');
    expect(text('inspMolDipole')).to.equal('0.00 D');
  });

  it('shows "—" when there is no atom', () => {
    SimState.atoms = [];
    SimState.selectedAtomId = null;
    render();
    for (const id of IDS) expect(text(id), id).to.equal('—');
  });

  it('reads Charge_Model charges from Sim_Worker snapshots (mol_h2o, sqe-dsf; Req 9.7)', async () => {
    await initWasm();
    expect(wasmReady()).to.equal(true);
    wasmControls().setConfig('sqe-dsf');
    expect(await wasmLoadScene('mol_h2o')).to.not.equal(null);
    const o = SimState.atoms.find((a) => a.symbol === 'O');
    // Wait for a snapshot after the first Charge_Model solve.
    const t0 = performance.now();
    while (!(Math.abs(o.qPartial + 0.66) > 1e-3) && performance.now() - t0 < 5000) {
      await new Promise((r) => setTimeout(r, 20));
      stepPhysicsWasm();
    }
    SimState.selectedAtomId = o.id;
    render();
    expect(text('inspPartialQ')).to.match(/^−0\.\d{3} e$/);
    expect(text('inspPartialQ')).to.not.equal('−0.660 e');
    expect(text('inspFormalQ')).to.equal('0');
    expect(text('inspMolCharge')).to.equal('0.00 e');
    expect(Number.parseFloat(text('inspMolDipole'))).to.be.within(1, 3);
    wasmControls().setConfig('baseline');
  });
});
