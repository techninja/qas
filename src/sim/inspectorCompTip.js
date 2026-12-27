/**
 * Long-press tooltips in the Inspector's composition section (subatomic-
 * expansion checkpoint 12, Req 32.4, 26.12). A `title` shows on hover only,
 * so a touch user could not read the ±p / ±n teaching note (task 11.4) or
 * the branch percentages of the stability badge (task 11.6). A press held
 * `TIP_MS` on an element of the section that has a `title` (the four
 * nucleon buttons, the stability badge and its Illustrative_Marker, the
 * nuclide, the Unsupported_Element tag) shows that title in
 * `#inspCompTip`, and the release does not fire a button. A tap still
 * fires it. The ±e buttons have no title, so a long press on them is a
 * press. The press logic is the Toolbar's (`utils/longPressTip.js`).
 *
 * The tooltip stays `COMP_TIP_HOLD_MS` after the release, long enough to
 * read the teaching note, or until the next press anywhere on the page.
 * @module sim/inspectorCompTip
 */
import { placeTip, watchLongPress } from '#utils/longPressTip.js';

/** ms the tooltip stays after the release: the teaching note is about 70 words. */
export const COMP_TIP_HOLD_MS = 15000;

/**
 * The element with a tooltip that `e` lands on inside `host`, or null.
 * @param {HTMLElement} host @param {Event} e
 */
function titled(host, e) {
  const t = /** @type {Element | null} */ (e.target);
  const el = /** @type {HTMLElement | null} */ (t?.closest?.('[title]') ?? null);
  return el && el !== host && host.contains(el) && el.getAttribute('title') ? el : null;
}

/**
 * Watch the composition section `#inspComp` inside `root` for long presses.
 * Returns the cleanup, or null when the section or its tooltip is missing.
 * @param {Document | Element} [root]
 * @returns {(() => void) | null}
 */
export function bootCompTip(root = document) {
  const host = /** @type {HTMLElement | null} */ (root.querySelector('#inspComp'));
  const tip = /** @type {HTMLElement | null} */ (root.querySelector('#inspCompTip'));
  if (!host || !tip) return null;
  const hide = () => void (tip.hidden = true);
  const stop = watchLongPress(host, {
    targetOf: (e) => titled(host, e),
    show: (el) => placeTip(tip, el, el.getAttribute('title') ?? ''),
    hide,
    holdMs: COMP_TIP_HOLD_MS,
  });
  const outside = (/** @type {Event} */ e) => {
    if (!host.contains(/** @type {Node} */ (e.target))) hide();
  };
  document.addEventListener('pointerdown', outside, true);
  return () => {
    stop();
    document.removeEventListener('pointerdown', outside, true);
  };
}
