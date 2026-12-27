/**
 * Floating_Panel movement by the Panel_Header (Req 3.5, 3.10, 3.11): a
 * pointer drag (mouse, pen, and touch through the Pointer_Events_API, with
 * pointer capture) anywhere on the Panel_Header except its buttons, and
 * arrow-key nudges on the focused move handle. A move starts once the
 * pointer passes `DRAG_SLOP_PX`; dragging a docked panel past it changes the
 * panel to `window` at the pointer, keeping the grab offset.
 *
 * In `bar` the whole panel is its Panel_Header (title, one-line summary, and
 * buttons), so a press anywhere on it but a control drags; in `window` and
 * `docked` only the header strip does, and the body scrolls and clicks as
 * usual.
 * @module components/molecules/floating-panel/floatingPanelDrag
 */
import { moveTo, persist, rootOf, setState } from './floatingPanelPlace.js';

/** @typedef {import('./floatingPanelPlace.js').PanelHost} PanelHost */

/** Arrow-key nudge step in CSS px; Shift multiplies it by `NUDGE_FAST`. */
export const NUDGE_PX = 10;
export const NUDGE_FAST = 5;

/** Pointer travel, in CSS px, before a press on the Panel_Header moves the panel. */
export const DRAG_SLOP_PX = 6;

/** Controls inside the Panel_Header that click instead of dragging (the move handle drags). */
const CONTROLS = 'button, a, input, select, textarea, label, summary, [data-fp-nodrag]';

/** @type {Record<string, [number, number]>} */
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** @type {WeakMap<PanelHost, { id: number, sx: number, sy: number, ox: number, oy: number, moved: boolean }>} */
const drags = new WeakMap();

/**
 * True when a press on `target` drags `host`: inside its Panel_Header and
 * not on one of its controls (the move handle excepted).
 * @param {PanelHost} host @param {EventTarget | null} target
 */
export function grabbable(host, target) {
  const root = rootOf(host);
  if (!root || !(target instanceof Element) || !root.contains(target)) return false;
  const ctl = target.closest(CONTROLS);
  if (ctl && root.contains(ctl) && !ctl.hasAttribute('data-fp-handle')) return false;
  return host.state === 'bar' || Boolean(target.closest('.fp-head'));
}

/**
 * Leave the dock for a `window` whose top-left corner is (x, y).
 * @param {PanelHost} host @param {number} x @param {number} y
 */
function undock(host, x, y) {
  host.x = Math.round(x);
  host.y = Math.round(y);
  setState(host, 'window');
}

/**
 * Where the panel is drawn, as a top-left corner in its layer.
 * @param {PanelHost} host
 */
function drawnAt(host) {
  const root = rootOf(host);
  return host.state === 'docked' && root
    ? { x: root.offsetLeft, y: root.offsetTop }
    : { x: host.x, y: host.y };
}

/** @param {PanelHost} host @param {PointerEvent} e */
export function onDragStart(host, e) {
  if (e.button !== 0 || drags.has(host) || !grabbable(host, e.target)) return;
  try {
    /** @type {HTMLElement} */ (e.currentTarget).setPointerCapture(e.pointerId);
  } catch {
    // Synthetic or already-released pointer: move and up still reach the panel.
  }
  const o = drawnAt(host);
  drags.set(host, {
    id: e.pointerId,
    sx: e.clientX,
    sy: e.clientY,
    ox: o.x,
    oy: o.y,
    moved: false,
  });
  host.dragging = true;
}

/** @param {PanelHost} host @param {PointerEvent} e */
export function onDragMove(host, e) {
  const d = drags.get(host);
  if (!d || d.id !== e.pointerId) return;
  e.preventDefault();
  const dx = e.clientX - d.sx;
  const dy = e.clientY - d.sy;
  if (!d.moved && Math.hypot(dx, dy) < DRAG_SLOP_PX) return;
  d.moved = true;
  if (host.state === 'docked') undock(host, d.ox + dx, d.oy + dy);
  else moveTo(host, d.ox + dx, d.oy + dy);
}

/** @param {PanelHost} host @param {PointerEvent} e */
export function onDragEnd(host, e) {
  const d = drags.get(host);
  if (!d || d.id !== e.pointerId) return;
  drags.delete(host);
  host.dragging = false;
  if (d.moved) persist(host);
}

/**
 * Arrow keys nudge the panel while its move handle has focus; a docked
 * panel leaves the dock where it is drawn first.
 * @param {PanelHost} host @param {KeyboardEvent} e
 */
export function onHandleKey(host, e) {
  const dir = ARROWS[e.key];
  if (!dir) return;
  e.preventDefault();
  const step = e.shiftKey ? NUDGE_PX * NUDGE_FAST : NUDGE_PX;
  const o = drawnAt(host);
  if (host.state === 'docked') undock(host, o.x, o.y);
  moveTo(host, o.x + dir[0] * step, o.y + dir[1] * step);
  persist(host);
}
