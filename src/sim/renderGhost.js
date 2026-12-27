/**
 * Periodic_Ghost fade and cull (canvas-first-ui task 28.3; Req 36.2, 36.3,
 * 36.7, 36.9; design §29), pure. A Periodic_Ghost is drawn only within the
 * Ghost_Margin outside the drawn box, `GHOST_MARGIN_FRAC` of the box size on
 * each axis (the margin the Zoom_Fit keeps, `renderFit.js`), and fades from
 * `GHOST_ALPHA` at the box edge to nothing at the margin:
 *
 *   ghostAlpha(d, m) = GHOST_ALPHA · (1 − smoothstep(d / m)),  0 for d ≥ m
 *
 * On both axes the ghost takes the lesser of the two axes' alphas, so the
 * drawn region is the box grown by the margin, the Zoom_Fit footprint. The
 * eight neighbour tiles are cut to that region (`ghostBand`) and a tile whose
 * band misses the canvas is skipped before any per-atom work (`ghostTiles`).
 * The atom pass (`rendererAtomPass.js`) and the wrap-edge ghost bonds
 * (`rendererBondWrap.js`, by the segment midpoint) share these, so atoms and
 * bonds fade and cull together. Ghosts are never picked: `pickAtom` reads the
 * primary view atoms only (`renderPick.js`).
 * @module sim/renderGhost
 */
import { GHOST_MARGIN_FRAC } from '#sim/renderFit.js';

export { GHOST_MARGIN_FRAC };

/** Opacity of a Periodic_Ghost at the box edge. */
export const GHOST_ALPHA = 0.28;
/** Below one 8-bit step a ghost would change no pixel; the passes skip it. */
export const GHOST_ALPHA_MIN = 1 / 255;

/** @typedef {{ x: number, y: number, w: number, h: number }} Rect canvas px */
/** @typedef {{ x: number, y: number }} Margin the Ghost_Margin on each axis, px */
/** @typedef {{ tx: number, ty: number, band: Rect }} GhostTile */

/**
 * Opacity of a ghost `distOutsidePx` outside the box edge, for a Ghost_Margin
 * of `marginPx`: GHOST_ALPHA at the edge (or inside it), a smoothstep fall
 * with zero slope at both ends, and 0 at and beyond the margin. 0 for a
 * margin that is not > 0 or a distance that is NaN.
 * @param {number} distOutsidePx @param {number} marginPx
 */
export function ghostAlpha(distOutsidePx, marginPx) {
  if (!(marginPx > 0) || !(distOutsidePx < marginPx)) return 0;
  const t = Math.max(0, distOutsidePx) / marginPx;
  return GHOST_ALPHA * (1 - t * t * (3 - 2 * t));
}

/**
 * The Ghost_Margin of a drawn box, px per axis: `frac` of its drawn width and height.
 * @param {Rect} box @param {number} [frac]
 * @returns {Margin}
 */
export const ghostMargin = (box, frac = GHOST_MARGIN_FRAC) => ({
  x: frac * Math.abs(box.w),
  y: frac * Math.abs(box.h),
});

/**
 * Opacity of a ghost drawn at (x, y) px: the lesser of the two axes'
 * `ghostAlpha` by its distance outside the drawn `box`, so it is 0 outside
 * the box grown by `margin` and non-increasing in each axis's distance.
 * @param {number} x @param {number} y @param {Rect} box @param {Margin} margin
 */
export function ghostAlphaAt(x, y, box, margin) {
  const dx = Math.max(box.x - x, x - (box.x + box.w), 0);
  const dy = Math.max(box.y - y, y - (box.y + box.h), 0);
  return Math.min(ghostAlpha(dx, margin.x), ghostAlpha(dy, margin.y));
}

/** The rect of PBC tile (tx, ty): the drawn box moved by whole box sizes. @param {Rect} box */
export const tileRect = (box, tx, ty) => ({
  x: box.x + tx * box.w,
  y: box.y + ty * box.h,
  w: box.w,
  h: box.h,
});

/**
 * The part of `tile` within the Ghost_Margin of the drawn box: the tile cut
 * to the box grown by `margin`; null when that is empty (no margin).
 * @param {Rect} tile @param {Rect} box @param {Margin} margin
 * @returns {Rect | null}
 */
export function ghostBand(tile, box, margin) {
  const x0 = Math.max(tile.x, box.x - margin.x),
    x1 = Math.min(tile.x + tile.w, box.x + box.w + margin.x);
  const y0 = Math.max(tile.y, box.y - margin.y),
    y1 = Math.min(tile.y + tile.h, box.y + box.h + margin.y);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * Whether a ghost tile can draw anything: `tileRect` is its drawable part
 * (its Ghost_Margin band, `ghostBand`; null for none), and it can when that
 * comes within `padPx` of the canvas, the drawn radius a ghost centred just
 * off the canvas still reaches in by. A tile wholly beyond the Ghost_Margin
 * or wholly off the canvas is false, so it costs no per-atom work.
 * @param {Rect | null} tileRect @param {Rect} canvasRect @param {number} [padPx]
 */
export function ghostVisible(tileRect, canvasRect, padPx = 0) {
  if (!tileRect || !(tileRect.w > 0 && tileRect.h > 0)) return false;
  const p = Math.max(0, padPx || 0);
  return (
    tileRect.x < canvasRect.x + canvasRect.w + p &&
    tileRect.x + tileRect.w > canvasRect.x - p &&
    tileRect.y < canvasRect.y + canvasRect.h + p &&
    tileRect.y + tileRect.h > canvasRect.y - p
  );
}

/**
 * The neighbour tiles (tx, ty ∈ {−1, 0, 1}, not both 0) of the drawn box
 * that can draw a ghost on the canvas, with their Ghost_Margin bands.
 * @param {Rect} box @param {Margin} margin @param {Rect} canvasRect @param {number} [padPx]
 * @returns {GhostTile[]}
 */
export function ghostTiles(box, margin, canvasRect, padPx = 0) {
  const out = [];
  for (let tx = -1; tx <= 1; tx++)
    for (let ty = -1; ty <= 1; ty++) {
      if (tx === 0 && ty === 0) continue;
      const band = ghostBand(tileRect(box, tx, ty), box, margin);
      if (band && ghostVisible(band, canvasRect, padPx)) out.push({ tx, ty, band });
    }
  return out;
}
