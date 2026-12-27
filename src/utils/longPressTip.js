/**
 * Long-press tooltips (canvas-first-ui task 29.1, Req 38.3, 38.4; extracted
 * from `appToolbarTip.js` at subatomic-expansion checkpoint 12 so the
 * Inspector's composition section shares it). A touch has no hover to show
 * a `title`, so a press held `TIP_MS` on a target shows its tooltip, and the
 * release does not activate it. A tap, released sooner, activates the target
 * as before. A press that moves more than the tap slop first is no long
 * press. The tooltip stays `holdMs` after the release, or until the next
 * press in the host.
 *
 * Only Pointer Events are read, never the pointer type (canvas-first-ui Req
 * 28.7), so a mouse held as long gets the tooltip too. The browser's
 * long-press context menu is suppressed on the targets. Keyboard activation
 * is never suppressed.
 * @module utils/longPressTip
 */
import { isTap } from '#utils/toolbarState.js';

/** ms a still press takes to show its tooltip: the usual touch long press. */
export const TIP_MS = 500;
/** ms the tooltip stays after the long press is released (the Toolbar's). */
export const TIP_HOLD_MS = 1500;
/** Gap between the tooltip and its target and the mount edges, CSS px. */
const GAP_PX = 6;

/**
 * Show `tip` with `text` under `el`, or above it near the bottom of the
 * tip's offset parent, centred on `el` and kept inside that parent.
 * @param {HTMLElement} tip @param {HTMLElement} el @param {string} text
 */
export function placeTip(tip, el, text) {
  tip.textContent = text;
  tip.hidden = false; // laid out from here on, so it has an offset parent and a size
  const mount = tip.offsetParent;
  if (!mount) return;
  const b = el.getBoundingClientRect();
  const m = mount.getBoundingClientRect();
  const [w, h] = [tip.offsetWidth, tip.offsetHeight];
  const left = Math.max(
    GAP_PX,
    Math.min(b.left + b.width / 2 - w / 2 - m.left, m.width - w - GAP_PX),
  );
  const below = b.bottom - m.top + GAP_PX;
  const top = below + h > m.height - GAP_PX ? b.top - m.top - h - GAP_PX : below;
  Object.assign(tip.style, { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` });
}

/**
 * @typedef {object} LongPressOptions
 * @property {(e: Event) => HTMLElement | null} targetOf  the target a press lands on, or null
 * @property {(el: HTMLElement) => void} show  show the tooltip of `el`
 * @property {() => void} hide  hide the tooltip
 * @property {number} [holdMs]  ms the tooltip stays after the release
 * @property {(e: MouseEvent, flash: (el: HTMLElement, ms: number) => void) => void} [click]
 *   a click that no long press consumed; `flash` shows a tooltip for `ms`
 */

/**
 * Watch presses inside `host` for long presses (capture phase, so a long
 * press's click stops before any listener inside). Returns the cleanup.
 * @param {HTMLElement} host @param {LongPressOptions} o
 */
export function watchLongPress(host, o) {
  const holdMs = o.holdMs ?? TIP_HOLD_MS;
  /** @type {{ timer: any, hide: any, down: { id: number, x: number, y: number } | null, eat: HTMLElement | null }} */
  const s = { timer: 0, hide: 0, down: null, eat: null };
  const stop = () => (clearTimeout(s.timer), (s.timer = 0));
  const close = () => (clearTimeout(s.hide), o.hide());
  const flash = (/** @type {HTMLElement} */ el, /** @type {number} */ ms) => {
    close();
    o.show(el);
    s.hide = setTimeout(close, ms);
  };
  const release = () => {
    stop();
    if (s.eat) s.hide = setTimeout(close, holdMs);
  };
  /** @type {Record<string, (e: any) => void>} */
  const on = {
    pointerdown(e) {
      stop();
      close();
      s.eat = null;
      const el = o.targetOf(e);
      if (!el || e.button !== 0) return;
      s.down = { id: e.pointerId, x: e.clientX, y: e.clientY };
      s.timer = setTimeout(() => {
        s.timer = 0;
        s.eat = el;
        o.show(el);
      }, TIP_MS);
    },
    pointermove(e) {
      const d = s.down;
      if (s.timer && d?.id === e.pointerId && !isTap(d, { x: e.clientX, y: e.clientY })) stop();
    },
    pointerup: release,
    pointercancel: release,
    /** A long press's click does not activate (Req 38.3). */
    click(e) {
      if (s.eat?.contains(e.target)) {
        s.eat = null;
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      o.click?.(e, flash);
    },
    keydown: () => (s.eat = null),
    contextmenu: (e) => o.targetOf(e) && e.preventDefault(),
  };
  for (const [type, fn] of Object.entries(on)) host.addEventListener(type, fn, true);
  return () => {
    stop();
    clearTimeout(s.hide);
    for (const [type, fn] of Object.entries(on)) host.removeEventListener(type, fn, true);
  };
}
