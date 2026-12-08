/**
 * Docked Floating_Panel layout (Req 3.8, 3.9): a docked panel pins to the
 * left or right edge of its layer, from the bottom of the Toolbar to the
 * layer bottom. Panels docked on one side stack in DOM order and share that
 * height equally (design § 6).
 *
 * The Toolbar reserves the top of a dock column only while it sits at the
 * top edge and overlaps the column; a Toolbar moved away from the top leaves
 * the docked panels the full layer height. Layout offsets are read for the
 * Toolbar's top and height, so its autohide transform does not move the
 * column.
 * @module components/molecules/floating-panel/floatingPanelDock
 */
import { DOCK_SIDES, dockSlots } from '#utils/panelDock.js';

/** The Toolbar's bar box the dock columns stay under. */
export const TOOLBAR_SELECTOR = 'app-toolbar [data-tb-root]';

/** Gap between the Toolbar and the top of a dock column, CSS px. */
export const DOCK_GAP_PX = 8;

/** @typedef {import('./floatingPanelPlace.js').PanelHost} PanelHost */

/** @param {Element} p @returns {HTMLElement | null} */
const rootOf = (p) => p.querySelector(':scope > [data-fp-root]');

/**
 * Top of a dock column on `side`, `width` px wide, in `layer` px: below the
 * Toolbar when the Toolbar is at the top edge and over the column, else 0.
 * @param {HTMLElement} layer @param {'left' | 'right'} side @param {number} width
 */
export function dockTop(layer, side, width) {
  const doc = layer.ownerDocument;
  const tb = /** @type {HTMLElement | null} */ (doc.querySelector(TOOLBAR_SELECTOR));
  if (!tb?.offsetHeight || !tb.offsetParent) return 0;
  const L = layer.getBoundingClientRect();
  const top = tb.offsetParent.getBoundingClientRect().top - L.top + tb.offsetTop;
  if (top > tb.offsetHeight) return 0;
  const r = tb.getBoundingClientRect();
  const [a, b] = side === 'left' ? [0, width] : [L.width - width, L.width];
  const over = r.left - L.left < b && r.right - L.left > a;
  return over ? Math.round(top + tb.offsetHeight + DOCK_GAP_PX) : 0;
}

/**
 * Lay out every shown (neither hidden nor closed), docked `<floating-panel>`
 * child of `layer`: set each one's `dockTop` and `dockHeight` (changed values
 * only, so a render that calls this again settles). Before layout (a 0 px
 * layer) nothing changes.
 * @param {HTMLElement | null | undefined} layer
 */
export function layoutDock(layer) {
  if (!layer?.clientHeight) return;
  const docked = /** @type {PanelHost[]} */ ([...layer.children]).filter(
    (p) => p.localName === 'floating-panel' && p.state === 'docked' && !p.hidden && !p.closed,
  );
  for (const side of DOCK_SIDES) {
    const col = docked.filter((p) => p.dock === side);
    if (!col.length) continue;
    const width = Math.max(...col.map((p) => rootOf(p)?.offsetWidth ?? 0));
    const slots = dockSlots(col.length, dockTop(layer, side, width), layer.clientHeight);
    col.forEach((p, i) => {
      if (p.dockTop !== slots[i].top) p.dockTop = slots[i].top;
      if (p.dockHeight !== slots[i].height) p.dockHeight = slots[i].height;
    });
  }
}
