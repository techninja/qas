/**
 * Toolbar movement (Req 2.2, 2.6, 17.2): pointer drag by the move handle
 * (mouse, pen, touch), arrow-key nudges on the focused handle, clamping
 * inside the mount layer (`#toolbarMount`, the canvas bounds), and saving
 * the `ui.toolbar` record.
 *
 * A docked bar (`x < 0`) is centred on the top edge by CSS; the first drag
 * or nudge un-docks it from where it is drawn.
 * @module components/organisms/app-toolbar/appToolbarMove
 */
import { NUDGE_FAST, NUDGE_PX, isDocked, placeToolbar, saveToolbar } from '#utils/toolbarState.js';

/**
 * @typedef {HTMLElement & { x: number, y: number, autohide: boolean,
 *   dragging: boolean, labelsPref?: boolean | null }} MoveHost
 */

/** @type {Record<string, [number, number]>} */
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** @type {WeakMap<MoveHost, { id: number, sx: number, sy: number, ox: number, oy: number }>} */
const drags = new WeakMap();

/** @param {HTMLElement} host @returns {HTMLElement | null} */
export const rootOf = (host) => host.querySelector(':scope > [data-tb-root]');

/**
 * The box the bar must stay inside (its offset parent, or the viewport),
 * or null before layout.
 * @param {HTMLElement} root
 */
export function boundsOf(root) {
  const p = root.offsetParent;
  const c = p && p !== document.body ? p : document.documentElement;
  return c.clientWidth > 0 && c.clientHeight > 0
    ? { width: c.clientWidth, height: c.clientHeight }
    : null;
}

/**
 * Where the bar is drawn, as a top-left corner in its mount. Layout offsets
 * ignore the hide transform; a docked bar is shifted left by half its width.
 * @param {MoveHost} host
 */
function drawnAt(host) {
  const root = rootOf(host);
  if (!root || !isDocked(host.x)) return { x: host.x, y: host.y };
  return { x: Math.round(root.offsetLeft - root.offsetWidth / 2), y: root.offsetTop };
}

/**
 * Move the bar to (x, y), clamped inside its bounds. Before layout the
 * position is kept as given.
 * @param {MoveHost} host @param {number} x @param {number} y
 */
export function moveTo(host, x, y) {
  const root = rootOf(host);
  const bounds = root && boundsOf(root);
  // Rounded up so a fractional width never pokes past the edge (no scale transforms apply).
  const r = root?.getBoundingClientRect();
  const size = r ? { width: Math.ceil(r.width), height: Math.ceil(r.height) } : null;
  const p = bounds && size ? placeToolbar(x, y, size, bounds) : { x, y };
  if (p.x !== host.x) host.x = p.x;
  if (p.y !== host.y) host.y = p.y;
}

/** Re-clamp after a render or a resize. @param {MoveHost} host */
export const keepInBounds = (host) => moveTo(host, host.x, host.y);

/** Save `ui.toolbar`, the Toolbar_Labels setting included once set. @param {MoveHost} host */
export const persist = (host) =>
  saveToolbar({ x: host.x, y: host.y, autohide: host.autohide, labels: host.labelsPref });

/** @param {MoveHost} host @param {PointerEvent} e */
export function onDragStart(host, e) {
  if (e.button !== 0 || drags.has(host)) return;
  try {
    /** @type {HTMLElement} */ (e.currentTarget).setPointerCapture(e.pointerId);
  } catch {
    // Synthetic or already-released pointer: move and up still reach the handle.
  }
  const p = drawnAt(host);
  drags.set(host, { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y });
  host.dragging = true;
}

/** @param {MoveHost} host @param {PointerEvent} e */
export function onDragMove(host, e) {
  const d = drags.get(host);
  if (!d || d.id !== e.pointerId) return;
  e.preventDefault();
  if (e.clientX === d.sx && e.clientY === d.sy) return;
  moveTo(host, Math.max(0, d.ox + e.clientX - d.sx), d.oy + e.clientY - d.sy);
}

/** @param {MoveHost} host @param {PointerEvent} e */
export function onDragEnd(host, e) {
  const d = drags.get(host);
  if (!d || d.id !== e.pointerId) return;
  drags.delete(host);
  host.dragging = false;
  persist(host);
}

/**
 * Arrow keys nudge the bar while its handle has focus.
 * @param {MoveHost} host @param {KeyboardEvent} e
 */
export function onHandleKey(host, e) {
  const dir = ARROWS[e.key];
  if (!dir) return;
  e.preventDefault();
  e.stopPropagation();
  const step = e.shiftKey ? NUDGE_PX * NUDGE_FAST : NUDGE_PX;
  const p = drawnAt(host);
  moveTo(host, Math.max(0, p.x + dir[0] * step), p.y + dir[1] * step);
  persist(host);
}
