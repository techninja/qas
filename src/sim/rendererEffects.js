/**
 * Phase-dependent canvas effects — BEC condensate, plasma arcs, wavefronts.
 * @module sim/rendererEffects
 */

import SimState from '#store/SimState.js';
import { drawElement, drawSymbol } from '#sim/atomDraw.js';
/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {(pm:number)=>number} sxd
 * @param {(pm:number)=>number} syd
 */
export function drawPhaseEffects(ctx, sxd, syd) {
  if (SimState.bathTemp <= 5 && SimState.atoms.length > 0) {
    ctx.save();
    for (const atom of SimState.atoms) {
      const r = drawElement(atom).covRadius * 2.15;
      const ax = sxd(atom.x),
        ay = syd(atom.y);
      const g = ctx.createRadialGradient(ax, ay, 4, ax, ay, r);
      g.addColorStop(0, 'rgba(99,102,241,0.22)');
      g.addColorStop(0.6, 'rgba(34,211,238,0.10)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ax, ay, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (SimState.bathTemp > 3800 && SimState.atoms.length > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(244,63,94,0.42)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < SimState.atoms.length; i++) {
      const a = SimState.atoms[i],
        b = SimState.atoms[(i + 1) % SimState.atoms.length];
      if (drawSymbol(a) === 'Ar' || drawSymbol(b) === 'Ar') continue;
      const ax = sxd(a.x),
        ay = syd(a.y),
        bx = sxd(b.x),
        by = syd(b.y);
      if (Math.hypot(bx - ax, by - ay) < 190 && Math.random() < 0.35) {
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(
          (ax + bx) * 0.5 + (Math.random() - 0.5) * 18,
          (ay + by) * 0.5 + (Math.random() - 0.5) * 18,
        );
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/** @param {CanvasRenderingContext2D} ctx */
export function drawWavefronts(ctx) {
  for (let i = SimState.waves.length - 1; i >= 0; i--) {
    const wv = SimState.waves[i];
    wv.r += 2.6;
    wv.alpha *= 0.93;
    if (wv.alpha < 0.04 || wv.r > wv.maxR) {
      SimState.waves.splice(i, 1);
      continue;
    }
    ctx.strokeStyle = wv.color;
    ctx.globalAlpha = wv.alpha;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wv.x, wv.y, wv.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
