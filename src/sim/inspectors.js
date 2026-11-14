/**
 * Subatomic quark QCD inspector and Morse potential curve canvas renderers.
 * @module sim/inspectors
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getBondParams, computePaulingIonicPercent } from '#data/bondHelpers.js';
import { getAtomById, getAtomBonds } from '#sim/atomManager.js';

export function renderQuarkInspector() {
  const qc = document.getElementById('quarkCanvas');
  if (!qc) return;
  const ctx = qc.getContext('2d'),
    w = qc.width,
    h = qc.height;
  ctx.clearRect(0, 0, w, h);
  const atom = getAtomById(SimState.selectedAtomId) || SimState.atoms[0];
  if (!atom) return;
  const el = ELEMENTS[atom.symbol],
    total = el.Z + atom.neutrons,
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
    const isP = n < Math.ceil((el.Z / total) * vis),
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
  document.getElementById('quarkCountReadout').textContent =
    `${el.Z}p + ${atom.neutrons}n = ${total * 3} quarks`;
}

export function renderMorseCurve() {
  const mc = document.getElementById('morseCanvas');
  if (!mc) return;
  const ctx = mc.getContext('2d'),
    w = mc.width,
    h = mc.height;
  ctx.clearRect(0, 0, w, h);
  const atom = getAtomById(SimState.selectedAtomId) || SimState.atoms[0];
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
