/**
 * Toolbar autohide (Req 2.3, 2.4): with autohide on, the bar fades out
 * after `idleMs` with no pointer input, and fades back in when the pointer
 * comes near the bar or the top edge, on a tap anywhere, or when keyboard
 * focus enters it. Any pointer input while shown restarts the idle timer.
 *
 * The bar is held shown while it is being dragged, while the pointer is
 * over it, while its popover is open, and while it holds keyboard focus
 * (`:focus-visible`; a mouse click that leaves a button focused does not
 * hold it). Hidden is `opacity: 0` with no pointer events, so Tab still
 * reaches the bar and reveals it. The fade is CSS; Reduced_Motion turns it
 * off (app-toolbar.css, Req 2.5).
 * @module components/organisms/app-toolbar/appToolbarHide
 */
import { inRevealZone, isTap } from '#utils/toolbarState.js';
import { rootOf } from './appToolbarMove.js';

/**
 * @typedef {HTMLElement & { autohide: boolean, idleMs: number, shown: boolean,
 *   dragging: boolean, popover: string }} HideHost
 */
/** @typedef {{ timer: ReturnType<typeof setTimeout> | 0, hover: boolean, downs: Map<number, { x: number, y: number }> }} HideState */

/** @type {WeakMap<HideHost, HideState>} */
const states = new WeakMap();

/** @param {HideHost} host @param {HideState} s */
function held(host, s) {
  if (host.dragging || s.hover || host.popover) return true;
  const a = host.ownerDocument.activeElement;
  return Boolean(a && a !== host && host.contains(a) && a.matches(':focus-visible'));
}

/** Restart the idle timer (none while autohide is off). @param {HideHost} host */
export function arm(host) {
  const s = states.get(host);
  if (!s) return;
  clearTimeout(s.timer);
  s.timer = 0;
  if (!host.autohide) return;
  s.timer = setTimeout(() => {
    s.timer = 0;
    if (!host.autohide) return;
    if (held(host, s)) arm(host);
    else {
      host.shown = false;
      host.popover = '';
    }
  }, host.idleMs);
}

/** Show the bar and restart the idle timer. @param {HideHost} host */
export function reveal(host) {
  if (!host.shown) host.shown = true;
  arm(host);
}

/** @param {HideHost} host @param {PointerEvent} e */
function nearBar(host, e) {
  const root = rootOf(host);
  if (!root) return false;
  const mount = root.offsetParent ?? host.ownerDocument.documentElement;
  const p = { x: e.clientX, y: e.clientY };
  return inRevealZone(p, root.getBoundingClientRect(), mount.getBoundingClientRect());
}

/**
 * Watch page-wide pointer input and start the idle timer. Returns the
 * disconnect cleanup.
 * @param {HideHost} host
 */
export function bootAutohide(host) {
  /** @type {HideState} */
  const s = { timer: 0, hover: false, downs: new Map() };
  states.set(host, s);
  const win = host.ownerDocument.defaultView ?? globalThis;
  /** @type {Record<string, (e: PointerEvent) => void>} */
  const on = {
    pointermove: (e) => (host.shown ? arm(host) : nearBar(host, e) && reveal(host)),
    pointerdown: (e) => {
      s.downs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (host.shown) arm(host);
    },
    pointerup: (e) => {
      const d = s.downs.get(e.pointerId);
      s.downs.delete(e.pointerId);
      if (host.shown || (d && isTap(d, { x: e.clientX, y: e.clientY }))) reveal(host);
    },
    pointercancel: (e) => s.downs.delete(e.pointerId),
  };
  const opts = { capture: true, passive: true };
  for (const [type, fn] of Object.entries(on)) win.addEventListener(type, fn, opts);
  arm(host);
  return () => {
    clearTimeout(s.timer);
    for (const [type, fn] of Object.entries(on)) win.removeEventListener(type, fn, opts);
    states.delete(host);
  };
}

/** Pointer over the bar holds it shown. @param {HideHost} host */
export function onEnter(host) {
  const s = states.get(host);
  if (s) s.hover = true;
}

/** @param {HideHost} host */
export function onLeave(host) {
  const s = states.get(host);
  if (s) s.hover = false;
  arm(host);
}

/** Keyboard focus entering the bar reveals it (Req 17.2). @param {HideHost} host */
export const onFocusIn = (host) => reveal(host);

/** @param {HideHost} host */
export const onFocusOut = (host) => arm(host);
