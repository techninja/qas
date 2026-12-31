/**
 * Pure chip anchor — returns the CSS top/left position (px) for the
 * Current_Experiment_Chip that keeps an 8 px gap to the Toolbar,
 * Toolbar_Handle, Mode_Chip and Lab_Coach rectangles.
 *
 * Design Component 3 / guided-labs task 1.4.
 * @module sim/experimentChipAnchor
 */

const GAP = 8;

/**
 * @typedef {{ x: number, y: number, w: number, h: number }} Rect
 * @typedef {{ top: number, left: number }} Position
 */

/**
 * True when `r` (with GAP margin) overlaps `chip` placed at (cx, cy).
 * @param {Rect} r @param {number} cx @param {number} cy @param {number} cw @param {number} ch
 */
function overlaps(r, cx, cy, cw, ch) {
  return cx < r.x + r.w + GAP && cx + cw > r.x - GAP && cy < r.y + r.h + GAP && cy + ch > r.y - GAP;
}

/**
 * True when the chip at (cx, cy) is fully inside the viewport.
 * @param {number} cx @param {number} cy @param {number} cw @param {number} ch
 * @param {number} vw @param {number} vh
 */
function inViewport(cx, cy, cw, ch, vw, vh) {
  return cx >= GAP && cy >= GAP && cx + cw <= vw - GAP && cy + ch <= vh - GAP;
}

/**
 * Compute the chip's CSS position.
 *
 * @param {{ w: number, h: number }} chip       - Chip dimensions in px
 * @param {{ w: number, h: number }} viewport   - Viewport dimensions in px
 * @param {Rect[]} obstacles                    - Bounding rects to avoid
 * @returns {Position}
 */
export function chipAnchor(chip, viewport, obstacles) {
  const { w: cw, h: ch } = chip;
  const { w: vw, h: vh } = viewport;

  // Candidate positions: bottom-left first (toolbar defaults to top edge),
  // then bottom-right, top-right, top-left as last resort.
  const candidates = [
    { top: vh - ch - GAP - 4, left: GAP + 4 },
    { top: vh - ch - GAP - 4, left: vw - cw - GAP - 4 },
    { top: GAP + 4, left: vw - cw - GAP - 4 },
    { top: GAP + 4, left: GAP + 4 },
  ];

  for (const pos of candidates) {
    const { top, left } = pos;
    if (!inViewport(left, top, cw, ch, vw, vh)) continue;
    const blocked = obstacles.some((r) => overlaps(r, left, top, cw, ch));
    if (!blocked) return pos;
  }

  // Fallback: bottom-left regardless
  return { top: vh - ch - GAP - 4, left: GAP + 4 };
}
