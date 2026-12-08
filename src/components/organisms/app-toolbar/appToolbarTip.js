/**
 * Long-press tooltips on the Toolbar (canvas-first-ui task 29.1; Req 38.3,
 * 38.4; design §31). A touch has no hover to show a `title`, so a press held
 * `TIP_MS` on any Toolbar button (the row, the "more" menu, the move handle,
 * and the Toolbar_Handle's Tool_Chip and grip) shows that button's tooltip,
 * its accessible name, and the release does not activate it. A tap, released
 * sooner, activates the button as before. A press that moves more than the
 * tap slop first is no long press. The tooltip stays `TIP_HOLD_MS` after the
 * release, or until the next press.
 *
 * One `role="tooltip"` element (`[data-tb-tip]`, a sibling of the bar so it
 * shows over the autohidden bar's handle too) is placed under the button,
 * or above it near the mount's bottom, inside the mount. Only Pointer Events
 * are read, never the pointer type (Req 28.7), so a mouse held as long gets
 * the tooltip too. The browser's long-press context menu is suppressed on the
 * buttons. Keyboard activation is never suppressed.
 *
 * A disabled button (`aria-disabled="true"`) stays focusable and tappable so
 * it can explain itself (task 31.2, Req 41.2): a tap or a keyboard press on
 * it, which runs nothing, shows its tooltip, whose name says why, for
 * `TIP_WHY_MS`. The Cloud_Mode button names why the clouds cannot draw.
 * @module components/organisms/app-toolbar/appToolbarTip
 */
import { isTap } from '#utils/toolbarState.js';

/** ms a still press on a Toolbar button takes to show its tooltip: the usual touch long press. */
export const TIP_MS = 500;
/** ms the tooltip stays after the long press is released. */
export const TIP_HOLD_MS = 1500;
/** ms the tooltip of a tapped disabled button stays: long enough to read its reason. */
export const TIP_WHY_MS = 5000;
/** Id of the tooltip element. */
export const TIP_ID = 'toolbarTip';
/** Gap between the tooltip and its button and the mount edges, CSS px. */
const GAP_PX = 6;

/** @typedef {{ id: number, x: number, y: number }} Down */

/** The Toolbar button `e` lands on, or null. @param {HTMLElement} host @param {Event} e */
function buttonOf(host, e) {
  const t = /** @type {Element | null} */ (e.target);
  const btn = t?.closest?.('button');
  return btn && host.contains(btn) ? /** @type {HTMLElement} */ (btn) : null;
}

/** @param {HTMLElement} host */
const tipOf = (host) =>
  /** @type {HTMLElement | null} */ (host.querySelector(':scope > [data-tb-tip]'));

/**
 * Show `btn`'s tooltip next to it, inside the mount.
 * @param {HTMLElement} host @param {HTMLElement} btn
 */
export function showTip(host, btn) {
  const tip = tipOf(host);
  if (!tip) return;
  tip.textContent = btn.getAttribute('aria-label') ?? '';
  tip.hidden = false; // laid out from here on, so it has an offset parent and a size
  const mount = tip.offsetParent;
  if (!mount) return;
  const b = btn.getBoundingClientRect();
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
 * Watch presses on the toolbar's buttons for long presses. Returns the
 * disconnect cleanup.
 * @param {HTMLElement} host
 */
export function bootTip(host) {
  /** @type {{ timer: any, hide: any, down: Down | null, eat: HTMLElement | null }} */
  const s = { timer: 0, hide: 0, down: null, eat: null };
  const stop = () => (clearTimeout(s.timer), (s.timer = 0));
  const close = () => {
    clearTimeout(s.hide);
    const tip = tipOf(host);
    if (tip) tip.hidden = true;
  };
  /** @type {Record<string, (e: any) => void>} */
  const on = {
    pointerdown(e) {
      stop();
      close();
      s.eat = null;
      const btn = buttonOf(host, e);
      if (!btn || e.button !== 0) return;
      s.down = { id: e.pointerId, x: e.clientX, y: e.clientY };
      s.timer = setTimeout(() => {
        s.timer = 0;
        s.eat = btn;
        showTip(host, btn);
      }, TIP_MS);
    },
    pointermove(e) {
      const d = s.down;
      if (s.timer && d?.id === e.pointerId && !isTap(d, { x: e.clientX, y: e.clientY })) stop();
    },
    pointerup() {
      stop();
      if (s.eat) s.hide = setTimeout(close, TIP_HOLD_MS);
    },
    pointercancel() {
      stop();
      if (s.eat) s.hide = setTimeout(close, TIP_HOLD_MS);
    },
    /** A long press's click does not activate (Req 38.3); a disabled button's shows why. */
    click(e) {
      if (s.eat?.contains(e.target)) {
        s.eat = null;
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const btn = buttonOf(host, e);
      if (btn?.getAttribute('aria-disabled') !== 'true') return;
      close();
      showTip(host, btn);
      s.hide = setTimeout(close, TIP_WHY_MS);
    },
    keydown: () => (s.eat = null),
    contextmenu: (e) => buttonOf(host, e) && e.preventDefault(),
  };
  for (const [type, fn] of Object.entries(on)) host.addEventListener(type, fn, true);
  return () => {
    stop();
    clearTimeout(s.hide);
    for (const [type, fn] of Object.entries(on)) host.removeEventListener(type, fn, true);
  };
}
