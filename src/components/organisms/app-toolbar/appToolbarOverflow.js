/**
 * Toolbar_Overflow (Requirement 29, design § 22): the controls that do not
 * fit on the bar's one row move into a "more" popover under it, so the bar
 * never wraps onto the Floating_Panels (768 px) and every control stays
 * reachable on a phone.
 *
 * - The pure model (`overflowKeys`, `rowWidth`, `tabStops`, the more-button
 *   keys) is appToolbarOverflowKeys.js, re-exported here.
 * - `fitOverflow` measures the row against the mount width and sets the
 *   host's `overflow` (space-separated keys) when the set changes; the
 *   render then moves those buttons (`placeOverflow`, appToolbarSlot.js).
 * - `watchOverflow` refits when the mount resizes (ResizeObserver).
 * @module components/organisms/app-toolbar/appToolbarOverflow
 */
import { shownItems } from '#utils/toolbarItems.js';
import { rowItems } from '#utils/toolbarContexts.js';
import { boundsOf, rootOf } from './appToolbarMove.js';
import { MORE_KEY, overflowKeys } from './appToolbarOverflowKeys.js';

export * from './appToolbarOverflowKeys.js';

/** Gap the bar keeps from each mount edge, CSS px (the `.tb` max-width in app-toolbar.css). */
export const EDGE_PX = 4;

/** @typedef {import('./appToolbarOverflowKeys.js').RowMetrics} RowMetrics */

/** A computed length in px (0 for `normal`). @param {string} v */
const px = (v) => parseFloat(v) || 0;

/**
 * Measure the row in its mount; null before layout. Layout boxes only, so
 * the autohide transform and the docked centring do not change the result.
 * @param {HTMLElement} host
 * @returns {RowMetrics | null}
 */
export function measureRow(host) {
  const root = rootOf(host);
  const tools = /** @type {HTMLElement | null} */ (root?.querySelector('.tb-tools'));
  const handle = /** @type {HTMLElement | null} */ (root?.querySelector('[data-tb-handle]'));
  const bounds = root && boundsOf(root);
  if (!root || !tools?.parentElement || !handle?.offsetWidth || !bounds) return null;
  const cs = (/** @type {Element} */ el) => getComputedStyle(el);
  // The more button has data-sep, so the row always holds a group start.
  const group = tools.querySelector('[data-sep]');
  const left = tools.getBoundingClientRect().left - root.getBoundingClientRect().left;
  const right = px(cs(root).borderRightWidth) + px(cs(tools.parentElement).paddingRight);
  return {
    avail: bounds.width - 2 * EDGE_PX,
    base: Math.ceil(left + right),
    unit: handle.offsetWidth,
    gap: px(cs(tools).columnGap),
    sep: group ? px(cs(group).marginLeft) : 0,
  };
}

/**
 * Measure and set `host.overflow` (over the rendered items) when the set
 * changes; an emptied overflow closes its popover.
 * @param {HTMLElement & { overflow: string, popover: string, fullscreenSupported?: boolean }} host
 */
export function fitOverflow(host) {
  const m = measureRow(host);
  if (!m) return;
  // As drawn: the Interaction_Context groups, each after a separator, then the rest.
  const keys = overflowKeys(rowItems(shownItems(host)), m).join(' ');
  if (keys === host.overflow) return;
  host.overflow = keys;
  if (!keys && host.popover === MORE_KEY) host.popover = '';
}

/**
 * Refit whenever the mount (the host's parent, #toolbarMount) resizes.
 * Returns the cleanup.
 * @param {HTMLElement & { overflow: string, popover: string }} host
 */
export function watchOverflow(host) {
  const RO = globalThis.ResizeObserver;
  const mount = host.parentElement;
  if (!RO || !mount) return () => {};
  const ro = new RO(() => fitOverflow(host));
  ro.observe(mount);
  return () => ro.disconnect();
}
