/**
 * Selection overlay — smooth rounded convex-hull outline around selected
 * molecule. The atom marks and the frame's record are `rendererSelection.js`.
 * @module sim/rendererOverlay
 */

import SimState from '#store/SimState.js';
import { drawSymbol, recordOf } from '#sim/atomDraw.js';
import { getAtomById } from '#sim/atomManager.js';

const PAD = 10;

/**
 * Screen radius (px) of an atom's circle in the selection hull at atom size factor `k`.
 * @param {string} symbol @param {number} [k]
 */
export const hullRadius = (symbol, k = 1) => ((recordOf(symbol)?.covRadius ?? 40) * 0.38 + PAD) * k;

function cross(O, A, B) {
  return (A.x - O.x) * (B.y - O.y) - (A.y - O.y) * (B.x - O.x);
}

/** Andrew's monotone chain — returns lower+upper hull points in CCW order. */
function convexHull(pts) {
  if (pts.length < 2) return pts;
  const s = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const lo = [],
    hi = [];
  for (const p of s) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  for (let i = s.length - 1; i >= 0; i--) {
    const p = s[i];
    while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop();
    hi.push(p);
  }
  hi.pop();
  lo.pop();
  return [...lo, ...hi];
}

/** Draw a smooth rounded hull: straight edges replaced by arc tangents at each circle. */
function drawRoundedHull(ctx, circles) {
  if (circles.length === 1) {
    const c = circles[0];
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  // Expand each circle center into hull, then draw arcs at each vertex
  const centers = circles.map((c) => ({ x: c.x, y: c.y }));
  const hull = convexHull(centers);

  // Map hull centers back to their radii
  const hullCircles = hull.map(
    (h) => circles.find((c) => c.x === h.x && c.y === h.y) ?? { ...h, r: 20 },
  );

  const n = hullCircles.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const prev = hullCircles[(i + n - 1) % n];
    const cur = hullCircles[i];
    const next = hullCircles[(i + 1) % n];

    // Angle from prev→cur and cur→next
    const a1 = Math.atan2(cur.y - prev.y, cur.x - prev.x);
    const a2 = Math.atan2(next.y - cur.y, next.x - cur.x);

    // Arc on cur circle from incoming tangent angle to outgoing tangent angle
    ctx.arc(cur.x, cur.y, cur.r, a1 - Math.PI / 2, a2 - Math.PI / 2, false);
  }
  ctx.closePath();
  ctx.stroke();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {(pm:number)=>number} sxd
 * @param {(pm:number)=>number} syd
 * @param {number} dw domain width pm
 * @param {number} dh domain height pm
 * @param {number} [k] atom size factor of the Camera zoom (renderer.js `atomScale`)
 * @returns {{ id: number, x: number, y: number, r: number }[]} the hull's atom circles (px), [] when none
 */
export function drawMoleculeSelection(ctx, sxd, syd, dw, dh, k = 1) {
  if (!SimState.selectedMoleculeIds.size) return [];
  // Pick first selected atom as MIC reference
  const ids = [...SimState.selectedMoleculeIds];
  const refAtom = getAtomById(ids[0]);
  if (!refAtom) return [];
  const circles = [];
  for (const id of ids) {
    const a = getAtomById(id);
    if (!a) continue;
    const dx = a.x - refAtom.x;
    const dy = a.y - refAtom.y;
    const mx = dx - dw * Math.round(dx / dw);
    const my = dy - dh * Math.round(dy / dh);
    circles.push({
      id,
      x: sxd(refAtom.x + mx),
      y: syd(refAtom.y + my),
      r: hullRadius(drawSymbol(a), k),
    });
  }
  if (!circles.length) return [];
  ctx.save();
  ctx.strokeStyle = 'rgba(56,189,248,0.75)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  drawRoundedHull(ctx, circles);
  ctx.setLineDash([]);
  ctx.restore();
  return circles;
}
