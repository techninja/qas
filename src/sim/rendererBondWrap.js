/**
 * Bond segment geometry of the canvas renderer (split from rendererBonds.js):
 * the minimum-image partner delta and the wrap-edge ghost copies. In the
 * plain whole-box 2D view a bond whose far end lands outside the drawn box is
 * drawn again from the opposite edge, shifted by a box size: a Periodic_Ghost
 * bond. Since task 28.3 (Req 36.7) each copy fades by `ghostAlphaAt` of its
 * midpoint and is skipped past the Ghost_Margin, the fade and cull of the
 * ghost atoms (renderGhost.js), so bonds and atoms fade together.
 * `lastBondGhosts()` counts the copies the last frame drew and skipped.
 * @module sim/rendererBondWrap
 */
import { GHOST_ALPHA_MIN, ghostAlphaAt, ghostMargin } from '#sim/renderGhost.js';

/** MIC displacement in pm — mirrors physics.rs mic() */
const micD = (d, domain) => d - domain * Math.round(d / domain);

/** Stroke a straight segment. */
export const strokeLine = (ctx) => (x1, y1, x2, y2) => {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
};

/** @typedef {{ drawn: number, culled: number }} BondGhosts */
/** @type {BondGhosts} */
let ghosts = { drawn: 0, culled: 0 };
/** The wrap-edge ghost bond copies the last frame drew and skipped (past the Ghost_Margin). */
export const lastBondGhosts = () => ghosts;

/**
 * Bond geometry helpers for one frame.
 * @param {{ view: any, worldById: Map<number, any>, full: boolean, dw: number, dh: number,
 *           ppm: number, offX: number, offY: number }} g
 */
export function bondGeometry(g) {
  const { view, full, dw, dh, ppm, offX, offY } = g;
  const domPxW = dw * ppm,
    domPxH = dh * ppm;
  const box = { x: offX, y: offY, w: domPxW, h: domPxH };
  const margin = ghostMargin(box);
  const tally = (ghosts = { drawn: 0, culled: 0 });

  /** One ghost copy, faded by its midpoint's distance outside the box; none past the margin. */
  function ghostSeg(ctx, x1, y1, x2, y2, strokeFn) {
    const alpha = ghostAlphaAt((x1 + x2) / 2, (y1 + y2) / 2, box, margin);
    if (alpha < GHOST_ALPHA_MIN) return void tally.culled++;
    ctx.globalAlpha = alpha;
    strokeFn(x1, y1, x2, y2);
    ctx.globalAlpha = 1.0;
    tally.drawn++;
  }

  // Draw one bond segment given screen start point and MIC delta in px.
  // Also draws a ghost copy on the opposite side when the bond crosses a wrap edge.
  function drawWrapped(ctx, ax, ay, dxPx, dyPx, strokeFn) {
    strokeFn(ax, ay, ax + dxPx, ay + dyPx);
    // Ghost copies: if the bond endpoint lands outside the domain rect, mirror it
    const bx = ax + dxPx,
      by = ay + dyPx;
    const crossX = bx < offX || bx > offX + domPxW;
    const crossY = by < offY || by > offY + domPxH;
    const shiftX = crossX ? (bx < offX ? domPxW : -domPxW) : 0;
    const shiftY = crossY ? (by < offY ? domPxH : -domPxH) : 0;
    if (crossX || crossY)
      ghostSeg(ctx, ax + shiftX, ay + shiftY, bx + shiftX, by + shiftY, strokeFn);
    if (crossX && crossY) ghostSeg(ctx, ax + shiftX, ay, bx + shiftX, by, strokeFn);
  }

  /** Screen-px delta from view atom a to its bond partner (world atom bw), minimum image. */
  const partnerDelta = (a, bv, bw) => {
    if (full && bv) return [micD(bv.x - a.x, dw) * ppm, micD(bv.y - a.y, dh) * ppm];
    const [px, py] = view.partnerPm(a, bw);
    return [(px - a.x) * ppm, (py - a.y) * ppm];
  };
  // Ghost copies across the wrap edge only in the plain whole-box ortho view.
  const bondSeg = full
    ? drawWrapped
    : (c, ax, ay, dxPx, dyPx, strokeFn) => strokeFn(ax, ay, ax + dxPx, ay + dyPx);
  return { partnerDelta, bondSeg };
}
