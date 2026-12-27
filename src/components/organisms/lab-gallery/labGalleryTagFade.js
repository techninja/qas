/**
 * Lab_Gallery tag row overflow cue (split from lab-gallery.js). The tag
 * filter chips are one horizontally scrolling row; `data-more` on the row
 * names each edge that hides more chips (`start`, `end`, both, or empty),
 * and lab-gallery-body.css fades that edge so the row visibly continues.
 * @module components/organisms/lab-gallery/labGalleryTagFade
 */

/** Scroll slack in CSS px, so sub-pixel layout never shows a fade at the very end. */
const SLOP = 1;

/**
 * The edges of a horizontal scroller that hide content.
 * @param {{ scrollLeft: number, clientWidth: number, scrollWidth: number }} el
 * @returns {string} `'start'`, `'end'`, `'start end'`, or `''`.
 */
export function overflowEdges({ scrollLeft, clientWidth, scrollWidth }) {
  const edges = [];
  if (scrollLeft > SLOP) edges.push('start');
  if (scrollLeft + clientWidth < scrollWidth - SLOP) edges.push('end');
  return edges.join(' ');
}

/** Set `data-more` on the gallery's tag row (no-op before it renders). @param {Element} host */
export function markTagOverflow(host) {
  const row = /** @type {HTMLElement | null} */ (host.querySelector('.lab-tags'));
  if (row) row.dataset.more = overflowEdges(row);
}

/**
 * Re-mark the tag row when the viewport resizes (rotation, window resize).
 * Returns the disconnect function for hybrids `connect`.
 * @param {HTMLElement} host
 */
export function bindTagOverflow(host) {
  const win = host.ownerDocument.defaultView ?? globalThis;
  const onResize = () => markTagOverflow(host);
  win.addEventListener('resize', onResize);
  return () => win.removeEventListener('resize', onResize);
}
