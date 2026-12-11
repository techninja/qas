/**
 * Atom Inspector: the subatomic quark/nucleon canvas and the selected atom's
 * partial charge and Formal_Charge (Req 9.3). Every value comes from the
 * snapshot mirror in SimState; nothing here calls the kernel (Req 9.7).
 * Split from the former `inspectors.js`; the molecule half is `inspectorMolecule.js`.
 * @module sim/inspectorAtom
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomById } from '#sim/atomManager.js';
import { formatPartial, formatFormal } from '#sim/chargeFormat.js';

/** Set an element's text only when it changed (called several times per second). */
export function setText(id, text) {
  const el = document.getElementById(id);
  if (el && el.textContent !== text) el.textContent = text;
}

/** The selected atom, or the first atom when nothing is selected. */
export const inspectedAtom = () => getAtomById(SimState.selectedAtomId) || SimState.atoms[0];

/**
 * Show the selected atom's partial charge (`#inspPartialQ`) and
 * Formal_Charge (`#inspFormalQ`) from the latest snapshot.
 */
export function renderAtomCharges() {
  const atom = inspectedAtom();
  setText('inspPartialQ', atom ? formatPartial(atom.qPartial ?? atom.charge) : '—');
  setText('inspFormalQ', atom ? formatFormal(atom.formal) : '—');
}

export function renderQuarkInspector() {
  const qc = document.getElementById('quarkCanvas');
  if (!qc) return;
  const ctx = qc.getContext('2d'),
    w = qc.width,
    h = qc.height;
  ctx.clearRect(0, 0, w, h);
  const atom = inspectedAtom();
  // Z and N from the Snapshot composition when there is one (subatomic task 1.13).
  const Z = atom?.comp?.z ?? ELEMENTS[atom?.symbol]?.Z;
  if (!atom || !Z) return;
  const N = atom.comp?.n ?? atom.neutrons,
    total = Z + N,
    t = performance.now() * 0.003,
    cx = w * 0.5,
    cy = h * 0.5;
  const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 68);
  bg.addColorStop(0, 'rgba(99,102,241,0.22)');
  bg.addColorStop(1, 'rgba(15,23,42,0)');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, 68, 0, Math.PI * 2);
  ctx.fill();
  const vis = Math.min(12, total);
  for (let n = 0; n < vis; n++) {
    const isP = n < Math.ceil((Z / total) * vis),
      rr = vis === 1 ? 0 : n % 2 === 0 ? 18 : 36;
    const ang = (n / vis) * Math.PI * 2 + t * 0.35,
      nx = cx + Math.cos(ang) * rr + Math.sin(t * 2 + n) * 2.5,
      ny = cy + Math.sin(ang) * rr + Math.cos(t * 2 + n) * 2.5;
    ctx.fillStyle = isP ? 'rgba(244,63,94,0.18)' : 'rgba(56,189,248,0.16)';
    ctx.strokeStyle = isP ? 'rgba(244,63,94,0.6)' : 'rgba(56,189,248,0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(nx, ny, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const quarks = isP ? ['u', 'u', 'd'] : ['u', 'd', 'd'],
      qc2 = [];
    for (let q = 0; q < 3; q++) {
      const qa = t * 1.8 + n + (q * Math.PI * 2) / 3;
      qc2.push({ x: nx + Math.cos(qa) * 6.5, y: ny + Math.sin(qa) * 6.5, type: quarks[q] });
    }
    ctx.strokeStyle = 'rgba(165,180,252,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(qc2[0].x, qc2[0].y);
    ctx.lineTo(qc2[1].x, qc2[1].y);
    ctx.lineTo(qc2[2].x, qc2[2].y);
    ctx.closePath();
    ctx.stroke();
    for (const q of qc2) {
      ctx.fillStyle = q.type === 'u' ? '#fb7185' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(q.x, q.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  document.getElementById('quarkCountReadout').textContent = `${Z}p + ${N}n = ${total * 3} quarks`;
}
