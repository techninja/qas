/**
 * Nucleus_Marker of the canvas renderer (canvas-first-ui task 23.4,
 * Req 31.15; design §24). While the Splat_Renderer draws the clouds, each
 * drawn atom gets a small crisp dot at its nucleus on #simCanvas, over the
 * clouds: a light core in a dark casing (the `TEXT_OUTLINE` colour of the
 * atom labels), a fixed size in px so it reads at every zoom. It is the
 * position cue that replaces the core disc dropped in task 21.5, and it sits
 * at the projected nucleus (`_sx`, `_sy`), where the atom's cloud is
 * centred: there is no depth parallax over the clouds. An atom outside the
 * Focal_Slab draws its marker × (1 − dim).
 *
 * Contrast (`markerContrast`). The casing borders whatever lies under the
 * marker and the core borders the casing (19:1 or more on its own). Over a
 * dark colour the casing vanishes and the core stands out; over a bright
 * one the casing does. The worst colour under the marker is the mid grey
 * where the two ratios meet: grey 122 gives 4.10:1, and the core against
 * its casing is 13.1:1 or more, so the marker holds the 3:1 target of
 * Req 31.14 over the background, both phase colours, the rims and any cloud.
 * @module sim/rendererMarkers
 */
import { TEXT_OUTLINE } from '#sim/rendererAtomLabels.js';
import { contrast, over } from '#sim/splat/splatPalette.js';

/** The marker: core and casing colours (CSS and sRGB 0–255), casing opacity, radii (px). */
export const MARKER = Object.freeze({
  core: '#f8fafc',
  coreRgb: Object.freeze([248, 250, 252]),
  casing: TEXT_OUTLINE,
  casingRgb: Object.freeze([5, 8, 17]),
  casingAlpha: 0.85,
  coreR: 1.6,
  casingPx: 1.5,
});
/** Outer radius of a marker, px. */
export const MARKER_OUTER = MARKER.coreR + MARKER.casingPx;
/** A marker of opacity below this is not drawn. */
export const MARKER_MIN_ALPHA = 0.08;

/**
 * WCAG 2.1 contrast ratios of the marker over the sRGB colour `bg`: its core and its casing
 * (composited over `bg`) against `bg`, and its core against its casing.
 * @param {ArrayLike<number>} bg
 */
export function markerContrast(bg) {
  const casing = over(MARKER.casingRgb, MARKER.casingAlpha, bg);
  return {
    core: contrast(MARKER.coreRgb, bg),
    casing: contrast(casing, bg),
    inner: contrast(MARKER.coreRgb, casing),
  };
}

/**
 * Whether the marker reads at `min`:1 or more over `bg`: its edge (the better of core and
 * casing against `bg`) and its core within its casing.
 * @param {ArrayLike<number>} bg @param {number} [min]
 */
export function markerReads(bg, min = 3) {
  const c = markerContrast(bg);
  return Math.max(c.core, c.casing) >= min && c.inner >= min;
}

/** @typedef {{ x: number, y: number, a: number }} MarkerPoint  nucleus (px) and opacity */

/** One path of discs of radius `r` in `colour`. @param {CanvasRenderingContext2D} ctx @param {MarkerPoint[]} pts @param {number} r @param {string} colour */
function discs(ctx, pts, r, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (const p of pts) {
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

/**
 * The markers of the view atoms: each drawn atom's nucleus and opacity (1 − its slab dim).
 * @param {Iterable<{ _sx: number, _sy: number, _dim?: number }>} atoms
 * @param {number} w @param {number} h  the canvas, px
 * @returns {MarkerPoint[]}
 */
export function markerPoints(atoms, w, h) {
  /** @type {MarkerPoint[]} */
  const out = [];
  const m = MARKER_OUTER;
  for (const v of atoms) {
    const a = 1 - (v._dim ?? 0);
    if (a < MARKER_MIN_ALPHA || v._sx < -m || v._sx > w + m || v._sy < -m || v._sy > h + m)
      continue;
    out.push({ x: v._sx, y: v._sy, a });
  }
  return out;
}

/**
 * Draw the markers: the in-focus ones as one casing path and one core path, the dimmed ones
 * each at its opacity. Returns how many.
 * @param {CanvasRenderingContext2D} ctx @param {MarkerPoint[]} pts
 */
export function drawMarkers(ctx, pts) {
  if (!pts.length) return 0;
  ctx.save();
  const sharp = pts.filter((p) => p.a >= 0.999);
  const groups = [sharp, ...pts.filter((p) => p.a < 0.999).map((p) => [p])];
  for (const g of groups) {
    if (!g.length) continue;
    ctx.globalAlpha = Math.min(1, g[0].a);
    discs(ctx, g, MARKER_OUTER, MARKER.casing);
    discs(ctx, g, MARKER.coreR, MARKER.core);
  }
  ctx.restore();
  return pts.length;
}
