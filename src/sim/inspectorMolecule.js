/**
 * Molecule Inspector: the Morse potential canvas of the selected atom's
 * first bond, and the selected molecule's net charge and |μ| in debye
 * (Req 9.4). Values come from the snapshot mirror in SimState; the dipole
 * is computed as the CLI `--molecules` does (`moleculeCharge.js`) and no
 * kernel function is called (Req 9.7).
 * Split from the former `inspectors.js`; the atom half is `inspectorAtom.js`.
 * @module sim/inspectorMolecule
 */

import SimState from '#store/SimState.js';
import { getBondParams, computePaulingIonicPercent } from '#data/bondHelpers.js';
import { getAtomById, getAtomBonds } from '#sim/atomManager.js';
import { moleculeChargeOf } from '#sim/moleculeCharge.js';
import { formatNet, formatDipole } from '#sim/chargeFormat.js';
import {
  setText,
  inspectedAtom,
  renderAtomCharges,
} from '#sim/inspectorAtom.js';
import { renderSelectionInspector } from '#sim/inspectorPanel.js';
import { renderNucleusViews } from '#sim/nucleusView.js';
import { refreshCompButtons } from '#sim/inspectorCompButtons.js';

let _tick = 0;
/**
 * Per-frame Inspector refresh: both canvases every frame; the Selection's
 * molecule and atom (canvas-first-ui Req 5.4), the charges, and the
 * composition buttons' state (subatomic task 1.13) at ~10 Hz.
 */
export function renderInspectors() {
  renderNucleusViews();
  renderMorseCurve();
  if (_tick++ % 6 === 0) {
    renderSelectionInspector();
    renderAtomCharges();
    renderMoleculeCharges();
    refreshCompButtons();
  }
}

/**
 * Show the net charge (`#inspMolCharge`) and |μ| (`#inspMolDipole`) of the
 * molecule (reported-bond component) containing the selected atom.
 */
export function renderMoleculeCharges() {
  const atom = inspectedAtom();
  const box = [SimState.domainW, SimState.domainH, SimState.domainDepth ?? 0];
  const m = atom ? moleculeChargeOf(atom.id, SimState.atoms, SimState.bonds, box) : null;
  setText('inspMolCharge', m ? formatNet(m.q) : '—');
  setText('inspMolDipole', m ? formatDipole(m.dipoleD) : '—');
}

export function renderMorseCurve() {
  const mc = document.getElementById('morseCanvas');
  if (!mc) return;
  const ctx = mc.getContext('2d'),
    w = mc.width,
    h = mc.height;
  ctx.clearRect(0, 0, w, h);
  const atom = inspectedAtom();
  if (!atom) return;
  const bonds = getAtomBonds(atom.id);
  let partner = atom.symbol === 'H' ? 'F' : 'H',
    De = 565,
    r0 = 92,
    alpha = 2.219,
    ratio = 1.0;
  if (bonds.length > 0) {
    const b = bonds[0],
      other = getAtomById(b.a === atom.id ? b.b : b.a);
    if (other) {
      partner = other.symbol;
      De = b.De;
      r0 = b.r0_pm;
      alpha = b.alpha ?? 2.219;
      ratio = Math.hypot(other.x - atom.x, other.y - atom.y) / b.eqDist;
    }
  } else {
    const p = getBondParams(atom.symbol, partner);
    De = p.De;
    r0 = p.r0;
    alpha = p.alpha ?? 2.219;
  }
  document.getElementById('morseBondLabel').textContent = `${atom.symbol}–${partner} Potential`;
  document.getElementById('morseDe').textContent = `${De} kJ/mol`;
  document.getElementById('morseR0').textContent = `${r0} pm`;
  document.getElementById('morseIonic').textContent =
    `${computePaulingIonicPercent(atom.symbol, partner).toFixed(1)}%`;
  const zY = h * 0.28,
    depth = h * 0.56 * (De / 600);
  ctx.strokeStyle = 'rgba(148,163,184,0.3)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(30, zY);
  ctx.lineTo(w - 15, zY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let px = 35; px < w - 15; px++) {
    const rn = 0.55 + ((px - 35) / (w - 50)) * 2.2,
      s = rn - 1,
      e = 1 - Math.exp(-alpha * s),
      py = Math.max(10, Math.min(h - 10, zY - (e * e - 1) * depth));
    px === 35 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.stroke();
  const cr = Math.max(0.65, Math.min(2.6, ratio)),
    mx = 35 + ((cr - 0.55) / 2.2) * (w - 50),
    ms = cr - 1,
    me = 1 - Math.exp(-alpha * ms),
    my = Math.max(12, Math.min(h - 12, zY - (me * me - 1) * depth));
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
  ctx.fill();
}
