/**
 * Floating_Panel window resize grip (Req 3.12, optional): dragging the grip
 * at the bottom edge of a `window` panel sets its height `h` within the
 * layer bounds, persisted with the panel record (Req 3.6). A double click on
 * the grip returns the window to fitting its content (`h = 0`, up to 40 %
 * of the layer height, Req 3.7).
 * @module components/molecules/floating-panel/floatingPanelResize
 */
import { boundsOf, persist, rootOf } from './floatingPanelPlace.js';

/** @typedef {import('./floatingPanelPlace.js').PanelHost} PanelHost */

/** Smallest window height the grip sets, CSS px: the header and a line of content. */
export const MIN_WINDOW_PX = 96;

/** @type {WeakMap<PanelHost, { id: number, sy: number, sh: number }>} */
const grips = new WeakMap();

/**
 * Clamp a window height to [MIN_WINDOW_PX, room below the panel's top].
 * @param {number} h @param {number} room
 */
export const clampWindowHeight = (h, room) =>
  Math.round(Math.max(Math.min(MIN_WINDOW_PX, room), Math.min(h, room)));

/** @param {PanelHost} host @param {PointerEvent} e */
export function onGripStart(host, e) {
  const root = rootOf(host);
  if (e.button !== 0 || host.state !== 'window' || !root || grips.has(host)) return;
  e.stopPropagation();
  try {
    /** @type {HTMLElement} */ (e.currentTarget).setPointerCapture(e.pointerId);
  } catch {
    // Synthetic pointer: move and up still reach the grip.
  }
  grips.set(host, { id: e.pointerId, sy: e.clientY, sh: root.offsetHeight });
}

/** @param {PanelHost} host @param {PointerEvent} e */
export function onGripMove(host, e) {
  const g = grips.get(host);
  const root = rootOf(host);
  const bounds = root && boundsOf(root);
  if (!g || g.id !== e.pointerId || !bounds) return;
  e.preventDefault();
  e.stopPropagation();
  host.h = clampWindowHeight(g.sh + e.clientY - g.sy, bounds.height - host.y);
}

/** @param {PanelHost} host @param {PointerEvent} e */
export function onGripEnd(host, e) {
  const g = grips.get(host);
  if (!g || g.id !== e.pointerId) return;
  e.stopPropagation();
  grips.delete(host);
  persist(host);
}

/** Back to the content-fit height. @param {PanelHost} host */
export function onGripReset(host) {
  host.h = 0;
  persist(host);
}
