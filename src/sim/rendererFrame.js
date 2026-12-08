/**
 * Scene frame: the box boundary or the locality circle, the Adaptive_Grid,
 * far-LOD points (split from renderer.js).
 * @module sim/rendererFrame
 */

import { ELEMENTS } from '#data/elements.js';
import { gridDepth, gridLevels, gridLines, worldPerPxAt } from '#sim/renderGrid.js';

/**
 * Box-boundary ink (task 28.3, Req 36.1): sky-blue dashes, the near face (the
 * whole outline in 2D) strongest, over a dark casing so it reads across the
 * atoms it is drawn over; the four depth edges lighter and the far face
 * faintest, so the perspective reads.
 */
const SKY = '56,189,248';
export const BOX_STYLE = Object.freeze({
  dash: [8, 6],
  near: { rgb: SKY, alpha: 0.6, width: 1.5 },
  side: { rgb: SKY, alpha: 0.34, width: 1.25 },
  far: { rgb: SKY, alpha: 0.2, width: 1 },
  casing: { rgb: '15,23,42', alpha: 0.55, width: 3.5 },
  /** The locality circle keeps the old frame look. */
  circle: { rgb: SKY, alpha: 0.18, width: 1, dash: [6, 6] },
});

/** Stroke `paths` (point lists, screen px) in one ink and `dash` pattern ([] for solid). */
function strokePaths(ctx, ink, paths, dash = BOX_STYLE.dash) {
  ctx.strokeStyle = `rgba(${ink.rgb},${ink.alpha})`;
  ctx.lineWidth = ink.width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  for (const p of paths) {
    ctx.moveTo(p[0][0], p[0][1]);
    for (const q of p.slice(1)) ctx.lineTo(q[0], q[1]);
  }
  ctx.stroke();
}

/**
 * The simulation box boundary (task 28.3, Req 36.1; design §29), view-only,
 * in two parts: `part` 'back' is drawn under the atoms and 'front' over them
 * (`renderer.js`); absent, both.
 * - 2D: the box outline through `view.project`, dashed over its casing (front).
 * - 3D: the 12 projected box edges: the far face (z = −D/2) faintest and the
 *   depth edges lighter (back), the near face (z = +D/2) as the 2D outline
 *   (front), in front of every atom as the near face is.
 * - Locality view: the region's circle about its centre (`view.center`,
 *   renderLocality.js) at the centre's perspective scale, as before (back).
 * @param {CanvasRenderingContext2D} ctx @param {any} view  the `buildView` result
 * @param {'back' | 'front'} [part]
 * @returns {{ kind: 'circle' | 'rect' | 'box', near?: number[][], far?: number[][] }} the shape
 */
export function drawBoxBoundary(ctx, view, part) {
  const [back, front] = [part !== 'front', part !== 'back'];
  ctx.save();
  let out;
  if (view.local) {
    const ink = BOX_STYLE.circle;
    const [sx, sy, s = 1] = view.project(...(view.center ?? view.focus));
    if (back) {
      ctx.strokeStyle = `rgba(${ink.rgb},${ink.alpha})`;
      ctx.lineWidth = ink.width;
      ctx.setLineDash(ink.dash);
      ctx.beginPath();
      ctx.arc(sx, sy, view.radius * view.scale * s, 0, Math.PI * 2);
      ctx.stroke();
    }
    out = { kind: 'circle' };
  } else {
    const [W, H, D = 0] = view.box;
    const deep = Boolean(view.persp) && D > 0;
    const ys = [0, 0, H, H]; // the corners (0, 0), (W, 0), (W, H), (0, H)
    const face = (z) => [0, W, W, 0].map((x, i) => view.project(x, ys[i], z).slice(0, 2));
    const loop = (p) => [...p, p[0]];
    const near = face(deep ? D / 2 : 0);
    out = { kind: deep ? 'box' : 'rect', near };
    if (deep) out.far = face(-D / 2);
    if (deep && back) {
      const sides = out.far.map((p, i) => [p, near[i]]); // the four depth edges
      strokePaths(ctx, BOX_STYLE.far, [loop(out.far)]);
      strokePaths(ctx, BOX_STYLE.side, sides);
    }
    if (front) {
      strokePaths(ctx, BOX_STYLE.casing, [loop(near)], []);
      strokePaths(ctx, BOX_STYLE.near, [loop(near)]);
    }
  }
  ctx.restore();
  return out;
}

/** Adaptive_Grid ink: calm slate hairlines, the major lines a little stronger. */
export const GRID_STYLE = Object.freeze({ rgb: '148,163,184', minor: 0.07, major: 0.16 });

/** Stroke one Grid_Level's lines at weight `wt`: the minors, then the majors. */
function strokeLevel(ctx, lines, wt, w, h) {
  for (const major of [false, true]) {
    const a = (major ? GRID_STYLE.major : GRID_STYLE.minor) * wt;
    ctx.strokeStyle = `rgba(${GRID_STYLE.rgb},${a.toFixed(4)})`;
    ctx.beginPath();
    for (const l of lines.v.filter((g) => g.major === major)) {
      ctx.moveTo(l.at, 0);
      ctx.lineTo(l.at, h);
    }
    for (const l of lines.h.filter((g) => g.major === major)) {
      ctx.moveTo(0, l.at);
      ctx.lineTo(w, l.at);
    }
    ctx.stroke();
  }
}

/**
 * The Adaptive_Grid over the whole `w` × `h` canvas (task 28.2, Req 35.1–35.3,
 * 35.6): world-anchored lines through `view.project`, in the Focal_Slab plane
 * in the 3D view, at the 1-2-5 Grid_Level for the zoom and cross-faded to the
 * next one (`renderGrid.js`). View-only. Leaves the stroke style the old
 * fixed-step grid left for the passes after it.
 * @returns {import('#sim/renderGrid.js').GridLevels | null} the levels drawn
 */
export function drawAdaptiveGrid(ctx, view, w, h) {
  const z = gridDepth(view);
  const lv = gridLevels(worldPerPxAt(view, z));
  ctx.save();
  ctx.lineWidth = 1;
  if (lv) strokeLevel(ctx, gridLines(view, lv.fine, { w, h, z }), 1 - lv.t, w, h);
  if (lv && lv.t > 0 && lv.coarse !== lv.fine)
    strokeLevel(ctx, gridLines(view, lv.coarse, { w, h, z }), lv.t, w, h);
  ctx.restore();
  ctx.strokeStyle = 'rgba(30,41,59,0.35)';
  ctx.lineWidth = 1;
  return lv;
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
