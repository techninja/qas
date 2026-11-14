/**
 * Per-atom Gaussian orbital splat and Monte Carlo |Ψ|² dot renderer.
 * @module sim/rendererAtoms
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('#sim/atomManager.js').Atom} atom
 * @param {number} [z]
 */
export function drawAtom(ctx, atom, z = 0) {
  const el = ELEMENTS[atom.symbol];
  const sel = atom.id === SimState.selectedAtomId;
  const depthScale = 1 + z * 0.0008; // ±~8% size at z=±100px

  // EHT density scale: look up this atom in the current solver output
  const ehtIdx = SimState.ehtAtomIds.indexOf(atom.id);
  const ehtDensity = ehtIdx >= 0 && SimState.atomDensity ? SimState.atomDensity[ehtIdx] : null;
  const densityScale = ehtDensity != null ? Math.max(0.8, Math.min(1.6, ehtDensity / 2.0)) : 1.0;

  const cr = el.covRadius * (1.28 + Math.max(-0.35, (atom.electrons - el.Z) * 0.22)) * densityScale * depthScale;

  if (SimState.showGaussian && atom.electrons > 0) {
    const pulse = 1 + Math.sin(atom.phase) * 0.05,
      r = cr * pulse;
    const g = ctx.createRadialGradient(atom.x, atom.y, 2, atom.x, atom.y, r);
    g.addColorStop(0, el.glow);
    g.addColorStop(0.55, el.glow.replace(/0\.\d+\)/, '0.16)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(atom.x, atom.y, r, 0, Math.PI * 2);
    ctx.fill();
    if (el.Z >= 6) {
      for (let k = 0; k < 2; k++) {
        const a2 = atom.phase * 0.35 + k * Math.PI;
        const lx = atom.x + Math.cos(a2) * cr * 0.42,
          ly = atom.y + Math.sin(a2) * cr * 0.42,
          lr = cr * 0.52;
        const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, lr);
        lg.addColorStop(0, el.glow);
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (SimState.showMonteCarlo && atom.electrons > 0) {
    const dotCount = Math.round(Math.min(36, (ehtDensity ?? atom.electrons * 0.5) * 6));
    ctx.fillStyle = el.color;
    for (let d = 0; d < dotCount; d++) {
      const sa = atom.phase * (1.1 + (d % 3) * 0.4) + d * 2.39996;
      const rs = (0.22 + 0.65 * Math.abs(Math.sin(d * 1.7 + atom.phase * 0.8))) * cr;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(atom.x + Math.cos(sa) * rs - 1, atom.y + Math.sin(sa) * rs - 1, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  if (sel && !SimState.selectedMoleculeIds.has(atom.id)) {
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(atom.x, atom.y, cr * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const coreR = Math.max(11, Math.min(20, 9 + Math.cbrt(atom.mass) * 2.6));
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = el.color;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(atom.x, atom.y, coreR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 12px "JetBrains Mono",monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(atom.symbol === 'H' && atom.mass === 2 ? '²D' : atom.symbol, atom.x, atom.y + 0.5);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 9px "JetBrains Mono",monospace';
  ctx.fillText(`${atom.mass}`, atom.x - coreR - 4, atom.y - coreR + 2);
  if (atom.charge !== 0) {
    ctx.fillStyle = atom.charge > 0 ? '#fb7185' : '#38bdf8';
    ctx.font = '700 10px "JetBrains Mono",monospace';
    ctx.fillText(
      atom.charge > 0 ? `+${atom.charge}` : `${atom.charge}`,
      atom.x + coreR + 6,
      atom.y - coreR + 2,
    );
  }
}
