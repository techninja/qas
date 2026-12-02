/**
 * Floating_Panel placement: clamping a floating (`bar` or `window`) panel
 * inside its mount layer (Req 3.5), changing the Panel_State (choosing the
 * dock side on docking, Req 3.9, and re-laying out the dock columns), and
 * persisting the `ui.panel.<id>` record (Req 3.6).
 *
 * The panel root is positioned against its offset parent (`#panelLayer` in
 * the app); with no positioned ancestor it is clamped to the viewport. A
 * docked panel keeps its floating `x`/`y`, so leaving the dock by the state
 * button returns it to where it was.
 * @module components/molecules/floating-panel/floatingPanelPlace
 */
import { dispatch } from 'hybrids';
import { clampPanelPos, savePanel } from '#utils/panelState.js';
import { dockSide } from '#utils/panelDock.js';
import { layoutDock } from './floatingPanelDock.js';

/**
 * @typedef {HTMLElement & { panelId: string, state: import('#utils/panelState.js').PanelState,
 *   x: number, y: number, dock: import('#utils/panelDock.js').DockSide, h: number,
 *   dockTop: number, dockHeight: number, dragging: boolean }} PanelHost
 */

/** @param {PanelHost} host @returns {HTMLElement | null} */
export const rootOf = (host) => host.querySelector(':scope > [data-fp-root]');

/**
 * Size of the box the panel must stay inside (its offset parent, or the
 * viewport), or null while the panel is not rendered or before layout.
 * @param {HTMLElement} root
 */
export function boundsOf(root) {
  const p = root.offsetParent;
  if (!p) return null;
  const c = p !== document.body ? p : document.documentElement;
  return c.clientWidth > 0 && c.clientHeight > 0
    ? { width: c.clientWidth, height: c.clientHeight }
    : null;
}

/**
 * Move the panel to (x, y), clamped inside its bounds. Before layout, while
 * hidden, or before a new Panel_State has rendered (the root still has the
 * old size) the position is kept as given; the next render re-clamps it.
 * @param {PanelHost} host @param {number} x @param {number} y
 */
export function moveTo(host, x, y) {
  const root = rootOf(host);
  const bounds = root?.dataset.state === host.state && boundsOf(root);
  const size = root ? { width: root.offsetWidth, height: root.offsetHeight } : null;
  const p = bounds && size ? clampPanelPos(x, y, size, bounds) : { x, y };
  if (p.x !== host.x) host.x = p.x;
  if (p.y !== host.y) host.y = p.y;
}

/**
 * Re-clamp after a render or a resize (a state change can grow the panel
 * past an edge). A docked panel is placed by the dock layout instead.
 * @param {PanelHost} host
 */
export function keepInBounds(host) {
  if (host.state !== 'docked') moveTo(host, host.x, host.y);
}

/** Re-clamp the panel and re-lay out its layer's dock columns. @param {PanelHost} host */
export function relayout(host) {
  keepInBounds(host);
  layoutDock(host.parentElement);
}

/** Persist the panel's record when it has a `panel-id`. @param {PanelHost} host */
export function persist(host) {
  const { panelId, state, x, y, dock, h } = host;
  if (panelId) savePanel(panelId, { state, x, y, dock, h });
}

/**
 * Set, persist, and announce a Panel_State. Entering `docked` picks the
 * edge nearer the panel's centre (Req 3.9).
 * @param {PanelHost} host
 * @param {import('#utils/panelState.js').PanelState} state
 */
export function setState(host, state) {
  const root = rootOf(host);
  const bounds = root && boundsOf(root);
  if (state === 'docked' && host.state !== 'docked' && root && bounds)
    host.dock = dockSide(root.offsetLeft + root.offsetWidth / 2, bounds.width);
  host.state = state;
  persist(host);
  layoutDock(host.parentElement);
  dispatch(host, 'statechange', { bubbles: true, detail: { state } });
}
