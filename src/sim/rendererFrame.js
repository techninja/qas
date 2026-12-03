/**
 * Scene frame: box wireframe / locality circle, ortho grid, far-LOD points
 * (split from renderer.js).
 * @module sim/rendererFrame
 */

import { ELEMENTS } from '#data/elements.js';

/**
 * Box wireframe (perspective) or the locality circle (focused view): the
 * region's radius about its centre, the Camera focus (`view.center`,
 * renderLocality.js), at the centre's perspective scale.
 */
export function drawFrame(ctx, view) {
  ctx.save();
  ctx.strokeStyle = 'rgba(56,189,248,0.18)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  if (view.local) {
    const [sx, sy, s = 1] = view.project(...(view.center ?? view.focus));
    ctx.beginPath();
    ctx.arc(sx, sy, view.radius * view.scale * s, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const [W, H, D] = view.box;
    const zs = D > 0 ? [-D / 2, D / 2] : [0];
    const corner = (x, y, z) => view.project(x, y, z);
    for (const z of zs) {
      const p = [corner(0, 0, z), corner(W, 0, z), corner(W, H, z), corner(0, H, z)];
      ctx.beginPath();
      ctx.moveTo(p[0][0], p[0][1]);
      for (const q of [...p.slice(1), p[0]]) ctx.lineTo(q[0], q[1]);
      ctx.stroke();
    }
    if (zs.length === 2) {
      for (const [x, y] of [
        [0, 0],
        [W, 0],
        [W, H],
        [0, H],
      ]) {
        const a = corner(x, y, zs[0]),
          b = corner(x, y, zs[1]);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/**
 * Grid and dashed domain boundary within the domain area (plain whole-box
 * ortho view only). Sets the grid stroke style either way, as before.
 */
export function drawGrid(ctx, full, offX, offY, domW, domH) {
  ctx.strokeStyle = 'rgba(30,41,59,0.35)';
  ctx.lineWidth = 1;
  if (!full) return;
  ctx.save();
  ctx.translate(offX, offY);
  for (let x = 0; x < domW; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, domH);
    ctx.stroke();
  }
  for (let y = 0; y < domH; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(domW, y);
    ctx.stroke();
  }
  // Domain boundary — faint dashed outline so PBC edge is visible
  ctx.strokeStyle = 'rgba(56,189,248,0.18)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.strokeRect(0, 0, domW, domH);
  ctx.setLineDash([]);
  ctx.restore();
}

/** Far-LOD atom: a dot in the element colour. */
export function drawPoint(ctx, atom, x, y) {
  ctx.fillStyle = ELEMENTS[atom.symbol]?.color ?? '#94a3b8';
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.arc(x, y, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}
