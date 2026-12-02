/**
 * Docked Floating_Panel geometry (Requirement 3.8, 3.9), pure: the dock
 * sides, the side nearer a panel's centre, and the slots of the panels
 * docked on one side. Re-exported by `utils/panelState.js`; the DOM layout
 * that applies them is `floatingPanelDock.js`.
 * @module utils/panelDock
 */

/** @typedef {'left' | 'right'} DockSide */

/** The canvas edges a docked panel pins to; the first is the default. */
export const DOCK_SIDES = /** @type {readonly DockSide[]} */ (Object.freeze(['right', 'left']));

/** @param {unknown} d @returns {DockSide} `left`, or the default `right` for anything else. */
export const normalizeDock = (d) => (d === 'left' ? 'left' : 'right');

/**
 * The edge nearer a panel whose centre is at `cx` in a `width` wide layer
 * (Req 3.9); the exact middle docks right.
 * @param {number} cx @param {number} width
 * @returns {DockSide}
 */
export const dockSide = (cx, width) => (cx < width / 2 ? 'left' : 'right');

/**
 * Slots of `n` panels docked on one side, stacked from `top` to `height`
 * and sharing it equally, in whole px; the last slot takes the rounding
 * remainder so the column ends at `height` (Req 3.8).
 * @param {number} n @param {number} top @param {number} height
 * @returns {{ top: number, height: number }[]}
 */
export function dockSlots(n, top, height) {
  const t = Math.max(0, Math.round(top));
  const share = Math.max(0, Math.floor((height - t) / Math.max(1, n)));
  return Array.from({ length: n }, (_, i) => ({
    top: t + i * share,
    height: i === n - 1 ? Math.max(0, Math.floor(height) - t - i * share) : share,
  }));
}
