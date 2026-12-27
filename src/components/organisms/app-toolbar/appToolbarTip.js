/**
 * Long-press tooltips on the Toolbar (canvas-first-ui task 29.1; Req 38.3,
 * 38.4; design §31). A touch has no hover to show a `title`, so a press held
 * `TIP_MS` on any Toolbar button (the row, the "more" menu, the move handle,
 * and the Toolbar_Handle's Tool_Chip and grip) shows that button's tooltip,
 * its accessible name, and the release does not activate it. A tap, released
 * sooner, activates the button as before. A press that moves more than the
 * tap slop first is no long press. The tooltip stays `TIP_HOLD_MS` after the
 * release, or until the next press. The press logic and the placement are
 * `utils/longPressTip.js`, which the Inspector's composition section shares.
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
import { TIP_HOLD_MS, TIP_MS, placeTip, watchLongPress } from '#utils/longPressTip.js';

export { TIP_HOLD_MS, TIP_MS };
/** ms the tooltip of a tapped disabled button stays: long enough to read its reason. */
export const TIP_WHY_MS = 5000;
/** Id of the tooltip element. */
export const TIP_ID = 'toolbarTip';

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
  if (tip) placeTip(tip, btn, btn.getAttribute('aria-label') ?? '');
}

/**
 * Watch presses on the toolbar's buttons for long presses. Returns the
 * disconnect cleanup.
 * @param {HTMLElement} host
 */
export function bootTip(host) {
  return watchLongPress(host, {
    targetOf: (e) => buttonOf(host, e),
    show: (btn) => showTip(host, btn),
    hide() {
      const tip = tipOf(host);
      if (tip) tip.hidden = true;
    },
    /** A tapped disabled button shows why (task 31.2). */
    click(e, flash) {
      const btn = buttonOf(host, e);
      if (btn?.getAttribute('aria-disabled') === 'true') flash(btn, TIP_WHY_MS);
    },
  });
}
