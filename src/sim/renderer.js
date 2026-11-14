/**
 * Main simulation canvas renderer — grid, bonds, atoms, labels.
 * @module sim/renderer
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomById } from '#sim/atomManager.js';
import { detectMolecules } from '#sim/moleculeDetector.js';
import { drawAtom } from '#sim/rendererAtoms.js';
import { drawPhaseEffects, drawWavefronts } from '#sim/rendererEffects.js';
import { drawMoleculeSelection } from '#sim/rendererOverlay.js';
import { refreshMoleculeSelection } from '#pages/sandbox/sandboxEventsField.js';
import { sx, sy } from '#utils/coords.js';

export function renderSimulation() {
  const canvas = document.getElementById('simCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  refreshMoleculeSelection();

  ctx.strokeStyle = 'rgba(30,41,59,0.35)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  ctx.save();
  for (const bond of SimState.bonds) {
    const a = getAtomById(bond.a),
      b = getAtomById(bond.b);
    if (!a || !b) continue;
    const ax = sx(a.x), ay = sy(a.y), bx = sx(b.x), by = sy(b.y);
    const dChi = (ELEMENTS[b.symbol].chi || 2.2) - (ELEMENTS[a.symbol].chi || 2.2);
    const sf = Math.max(-0.32, Math.min(0.32, dChi * 0.14));
    const cx = (ax + bx) * 0.5 + (bx - ax) * sf,
      cy = (ay + by) * 0.5 + (by - ay) * sf;
    if (SimState.showGaussian) {
      // bond order from EHT scales midpoint splat opacity
      const boKey1 = `${bond.a}-${bond.b}`,
        boKey2 = `${bond.b}-${bond.a}`;
      const bo = SimState.bondOrders.get(boKey1) ?? SimState.bondOrders.get(boKey2) ?? 0.5;
      const boAlpha = Math.max(0.12, Math.min(0.55, Math.abs(bo) * 0.4 + 0.15));
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 54);
      g.addColorStop(0, `rgba(56,189,248,${boAlpha})`);
      g.addColorStop(0.5, `rgba(99,102,241,${(boAlpha * 0.45).toFixed(2)})`);
      g.addColorStop(1, 'rgba(15,23,42,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 54, 0, Math.PI * 2);
      ctx.fill();
    }
    const dist = Math.hypot(bx - ax, by - ay),
      strain = Math.min(1, Math.max(0, (dist - bond.eqDist * SimState.pxPerPm) / (bond.eqDist * SimState.pxPerPm)));
    ctx.strokeStyle =
      strain > 0.35 ? `rgba(251,113,133,${0.85 - strain * 0.4})` : 'rgba(148,163,184,0.55)';
    ctx.lineWidth = bond.ionicPct > 55 ? 2 : 3;
    if (bond.ionicPct > 55) ctx.setLineDash([5, 5]);
    else ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.setLineDash([]);
    if (SimState.showDipoles && Math.abs(dChi) >= 0.35) {
      ctx.fillStyle = 'rgba(226,232,240,0.78)';
      ctx.font = '500 10px "JetBrains Mono",monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`Δχ=${Math.abs(dChi).toFixed(2)}`, (ax + bx) * 0.5, (ay + by) * 0.5 - 8);
    }
  }
  ctx.restore();

  // Depth sort — atoms with lower z (further away) drawn first
  const sorted = [...SimState.atoms].sort((a, b) => a.z - b.z);
  for (const atom of sorted) drawAtom(ctx, atom, sx(atom.x), sy(atom.y), atom.z);
  drawMoleculeSelection(ctx);
  drawPhaseEffects(ctx);

  if (SimState.showMolLabels) {
    const clusters = detectMolecules();
    ctx.save();
    ctx.font = '600 10px "Inter",sans-serif';
    ctx.textAlign = 'center';
    for (const cl of clusters) {
      if (cl.atoms.length < 2 && !(cl.atoms.length === 1 && cl.atoms[0].symbol === 'Ar')) continue;
      const text =
        cl.atoms.length === 1 && cl.atoms[0].symbol === 'Ar'
          ? SimState.bathTemp > 3800
            ? 'Argon (Still Refuses to Bond)'
            : 'Argon (Inert Monatomic)'
          : `${cl.info.macroName} (${cl.info.formula})`;
      const py = Math.min(h - 14, sy(cl.bottomY) + 26),
        pw = ctx.measureText(text).width + 12;
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      ctx.strokeStyle = 'rgba(56,189,248,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sx(cl.cx) - pw * 0.5, py - 9, pw, 17, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(text, sx(cl.cx), py);
    }
    ctx.restore();
  }

  drawWavefronts(ctx);
}
