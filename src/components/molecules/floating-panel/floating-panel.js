/**
 * Floating_Panel molecule (Requirement 3, 40): a movable control surface over
 * the canvas with three Panel_States — `bar` (the Panel_Header only: title,
 * one-line summary, buttons), `window` (fits its content up to 40 % of the
 * layer height), `docked` (pinned to the nearer left or right edge below the
 * Toolbar). The Panel_Header has a move handle with a Panel_Grip and one
 * direct-transition button per other state, and, when `closable`, a close
 * button (task 29.3, floatingPanelButtons.js). A closed panel is hidden
 * (`closed` reflects, persisted) until reopened (`reopenPanel`, the page's
 * Panels_Menu).
 *
 * Content slot: light DOM has no `<slot>`, so the host's own children,
 * present at connect or appended later, are moved into the panel body
 * (`[data-fp-body]`, see floatingPanelSlot.js). In `bar` the body's
 * `[data-fp-summary]` and unmarked content form the header's summary line;
 * `[data-fp-detail]` content shows in `window` and `docked` only:
 *
 *   <floating-panel panel-id="inspector" label="Inspector" state="window" x="8" y="96">
 *     …content…
 *   </floating-panel>
 *
 * `state`, `x`, `y`, `dock`, `h` are the defaults; with a `panel-id` the
 * persisted `ui.panel.<id>` record overrides them and `closed` on connect (a
 * retired `collapsed` or `tall` restores as `bar` or `window`), and every
 * user change is saved back (Req 3.6, 3.13, 40.4). `state`, `dock`, and
 * `closed` reflect for CSS and the refit (sandboxFieldFit.js `watchDock`).
 * Markup: floatingPanelTemplate.js; the whole Panel_Header but its buttons
 * drags (floatingPanelDrag.js); a grip resizes a window
 * (floatingPanelResize.js); docked panels are laid out by
 * floatingPanelDock.js. Events (bubbling): `statechange` `{ state }`, and
 * `close` `{ keyboard }`.
 * @module components/molecules/floating-panel
 */
import { define } from 'hybrids';
import '#atoms/app-icon/app-icon.js';
import { loadPanel, normalizeDock, normalizePanelState } from '#utils/panelState.js';
import { keepInBounds, relayout } from './floatingPanelPlace.js';
import { layoutDock } from './floatingPanelDock.js';
import { adopt } from './floatingPanelSlot.js';
import { panelTemplate } from './floatingPanelTemplate.js';

/** @typedef {import('./floatingPanelTemplate.js').FloatingPanelHost} FloatingPanelHost */

/**
 * Capture content, restore the persisted record, watch for new content, and
 * re-place the panel when the viewport or the mount layer resizes (rotation,
 * window resize, or the header above #panelLayer growing once its styles and
 * fonts load, which would leave a bottom panel below the edge).
 * @param {FloatingPanelHost} host
 */
function boot(host) {
  adopt(host);
  if (host.panelId) Object.assign(host, loadPanel(host.panelId, host));
  const mo = new MutationObserver(() => adopt(host));
  mo.observe(host, { childList: true });
  const onResize = () => relayout(host);
  globalThis.addEventListener('resize', onResize);
  const ro = host.parentElement ? new ResizeObserver(onResize) : null;
  ro?.observe(/** @type {Element} */ (host.parentElement));
  return () => {
    mo.disconnect();
    ro?.disconnect();
    globalThis.removeEventListener('resize', onResize);
  };
}

/** Re-lay out the dock columns of the panel's layer. @param {FloatingPanelHost} host */
const redock = (host) => layoutDock(host.parentElement);

/** @type {import('hybrids').Component<FloatingPanelHost>} */
export default define({
  tag: 'floating-panel',
  /** Persistence id: the record is `ui.panel.<panelId>`; empty disables it. */
  panelId: { value: '', connect: boot },
  /** Accessible name and title. */
  label: 'Panel',
  /** Icon_Set name on the move handle at the start of the Panel_Header (default `handle`). */
  icon: '',
  /** Show the close button in every state: it closes the panel (Req 40.2, 40.4). */
  closable: false,
  /** Where the close button's tooltip says the panel reopens (a toggle-owned panel names its toggle). */
  reopenHint: "the toolbar's Panels menu",
  /** Closed: hidden until reopened; persisted, and its dock slot freed (Req 40.4). */
  closed: { value: false, reflect: true, observe: redock },
  state: { value: (_host, v) => normalizePanelState(v), reflect: true, observe: redock },
  /** Dock side, chosen when the panel docks (Req 3.9). */
  dock: { value: (_host, v) => normalizeDock(v), reflect: true, observe: redock },
  /** Window height set with the grip, CSS px; 0 fits the content. */
  h: 0,
  x: 8,
  y: 8,
  /** The edge docking would pick now (the Dock button's glyph, keepInBounds); not persisted. */
  edge: 'right',
  /** Dock slot from the dock layout (floatingPanelDock.js); not persisted. */
  dockTop: 0,
  dockHeight: 0,
  dragging: false,
  render: {
    value: panelTemplate,
    shadow: false,
    observe(host) {
      adopt(host);
      keepInBounds(host);
    },
  },
});
