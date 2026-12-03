/**
 * Per-atom Gaussian orbital splat and Monte Carlo |Ψ|² dot renderer. An atom
 * outside the Focal_Slab (its view-atom `_blur` > 0) is drawn out of focus
 * by `rendererDefocus.js` instead; `rendererSelection.js` draws the rings.
 * While the Splat_Renderer draws the clouds behind the canvas (`splatClouds`,
 * task 15.2): no glow or dots, and a see-through core fill, so the cloud is
 * the atom body and the symbol stays legible.
 * @module sim/rendererAtoms
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { drawDefocused } from '#sim/rendererDefocus.js';
import { splatClouds } from '#sim/splat/splatChoice.js';

const CORE_OVER_CLOUD = 0.3; // core fill opacity over a Splat_Renderer cloud

/**
 * Screen offset (px) of an atom's drawn centre at view depth `z` (pm): the
 * small parallax shift `drawAtom` applies (z > 0 shifts toward the viewer).
 * @param {number} z @returns {[number, number]}
 */
export const parallax = (z) => [z * 0.012, z * 0.008];

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('#sim/atomManager.js').Atom} atom
 * @param {number} screenX
 * @param {number} screenY
 * @param {number} [z]
 * @param {number} [k]  size factor of the Camera zoom (`atomScale`, renderer.js); 1 at zoom 1
 */
export function drawAtom(ctx, atom, screenX, screenY, z = 0, k = 1) {
  const el = ELEMENTS[atom.symbol];

  // 3D depth cues — z in pm, domain depth ~600pm so ±300pm is full range
  // Size: atoms closer to viewer (z>0) appear larger
  const depthScale = Math.max(0.45, Math.min(1.85, 1 + z * 0.0028));
  // Opacity: atoms behind the plane (z<0) fade; atoms in front stay vivid
  const depthAlpha = Math.max(0.35, Math.min(1.0, 1 + z * 0.0018));
  const [parallaxX, parallaxY] = parallax(z);
  const sx = screenX + parallaxX;
  const sy = screenY + parallaxY;

  // EHT density scale: look up this atom in the current solver output
  const ehtIdx = SimState.ehtAtomIds.indexOf(atom.id);
  const ehtDensity = ehtIdx >= 0 && SimState.atomDensity ? SimState.atomDensity[ehtIdx] : null;
  const densityScale =
    ehtDensity !== null && ehtDensity !== undefined
      ? Math.max(0.8, Math.min(1.6, ehtDensity / 2.0))
      : 1.0;

  const cr =
    el.covRadius *
    (1.28 + Math.max(-0.35, (atom.electrons - el.Z) * 0.22)) *
    densityScale *
    depthScale *
    k;
  const coreR = Math.max(11, Math.min(20, 9 + Math.cbrt(atom.mass) * 2.6)) * depthScale * k;
  // Outside the Focal_Slab (3D view, renderSlab.js): blurred and dimmed, no labels.
  if (atom._blur > 0) {
    return drawDefocused(ctx, el, sx, sy, coreR, depthAlpha * (1 - atom._dim), atom._blur);
  }

  ctx.globalAlpha = depthAlpha;

  // Behind-plane shadow halo: faint dark ring for atoms at z < -30pm
  if (z < -30) {
    const shadowR = cr * 1.15;
    const shadowAlpha = Math.min(0.45, (-z - 30) * 0.0012);
    ctx.save();
    ctx.globalAlpha = shadowAlpha * depthAlpha;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.beginPath();
    ctx.arc(sx + 3, sy + 3, shadowR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = depthAlpha;
  }

  const clouds = splatClouds();
  if (SimState.showGaussian && !clouds && atom.electrons > 0) {
    const pulse = 1 + Math.sin(atom.phase) * 0.05,
      r = cr * pulse;
    const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
    g.addColorStop(0, el.glow);
    g.addColorStop(0.55, el.glow.replace(/0\.\d+\)/, '0.16)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    if (el.Z >= 6) {
      for (let k = 0; k < 2; k++) {
        const a2 = atom.phase * 0.35 + k * Math.PI;
        const lx = sx + Math.cos(a2) * cr * 0.42,
          ly = sy + Math.sin(a2) * cr * 0.42,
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

  if (SimState.showMonteCarlo && !clouds && atom.electrons > 0) {
    const dotCount = Math.round(Math.min(36, (ehtDensity ?? atom.electrons * 0.5) * 6));
    ctx.fillStyle = el.color;
    for (let d = 0; d < dotCount; d++) {
      const sa = atom.phase * (1.1 + (d % 3) * 0.4) + d * 2.39996;
      const rs = (0.22 + 0.65 * Math.abs(Math.sin(d * 1.7 + atom.phase * 0.8))) * cr;
      ctx.globalAlpha = 0.55 * depthAlpha;
      ctx.fillRect(sx + Math.cos(sa) * rs - 1, sy + Math.sin(sa) * rs - 1, 2, 2);
    }
    ctx.globalAlpha = depthAlpha;
  }

  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = el.color;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(sx, sy, coreR, 0, Math.PI * 2);
  if (clouds) ctx.globalAlpha = depthAlpha * CORE_OVER_CLOUD;
  ctx.fill();
  ctx.globalAlpha = depthAlpha;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 12px "JetBrains Mono",monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(atom.symbol === 'H' && atom.mass === 2 ? '²D' : atom.symbol, sx, sy + 0.5);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 9px "JetBrains Mono",monospace';
  ctx.fillText(`${atom.mass}`, sx - coreR - 4, sy - coreR + 2);
  if (atom.charge !== 0) {
    ctx.fillStyle = atom.charge > 0 ? '#fb7185' : '#38bdf8';
    ctx.font = '700 10px "JetBrains Mono",monospace';
    ctx.fillText(
      atom.charge > 0 ? `+${atom.charge}` : `${atom.charge}`,
      sx + coreR + 6,
      sy - coreR + 2,
    );
  }

  ctx.globalAlpha = 1.0;
}
