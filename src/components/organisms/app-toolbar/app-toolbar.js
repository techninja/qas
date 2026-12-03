/**
 * Toolbar organism (Requirement 2, 4, 16, 17): the movable, autohiding bar
 * docked at the top of the canvas that renders the Default_Tools with
 * Icon_Set glyphs and shows the active Tool.
 *
 *   <app-toolbar drawer="developerDrawer">
 *     <div data-tb-popover="spawn">…spawn controls…</div>
 *   </app-toolbar>
 *
 * - Tools: the grab Tools (Optical_Tweezer, AFM_Tip) and the Slingshot
 *   select through `trapTool.selectTool(id)` (`#sim/trapTool.js`, persisted
 *   as `ui.tool`), are `aria-pressed`, and fire `toolchange` `{ tool }`.
 *   `trapTool` defaults to `createTrapTool()`; assign the pointer's instance
 *   to share it (the page's starts on the Device_Default_Tool).
 * - Actions: every other button fires a bubbling `toolbar-action`
 *   `{ action }`; the page binds them (`#pages/sandbox/sandboxEventsToolbar.js`).
 *   `spawn` also toggles the popover, `autohide` toggles autohide.
 * - State the page mirrors in: `paused`, `audio`, `drawerOpen`, `panelsHidden`,
 *   `fullscreen`, `fullscreenSupported` (false omits the Fullscreen_Toggle),
 *   and `cloudMode` (the Cloud_Mode button's face).
 * - Position and autohide persist as `ui.toolbar` `{ x, y, autohide }`;
 *   `x < 0` is docked (centred on the top edge, the first-load default).
 * - Toolbar_Overflow (Req 29): the row is measured against the mount width
 *   (on render and on mount resizes) and the controls that do not fit move
 *   into a popover behind a trailing "more" button (appToolbarOverflow.js).
 * - Keyboard: the handle is its own tab stop (arrow keys move the bar); the
 *   tools are one roving tab stop (arrow keys, Home, End), the more button
 *   included, and the open overflow is another; Escape closes a popover.
 *   Light DOM, styled by app-toolbar.css and app-toolbar-items.css.
 * Handlers: appToolbarActions.js; markup: appToolbarTemplate.js.
 * @module components/organisms/app-toolbar
 */
import { define } from 'hybrids';
import '#atoms/app-icon/app-icon.js';
import { DEFAULT_TOOL, createTrapTool } from '#sim/trapTool.js';
import { DEFAULT_CLOUD_MODE } from '#sim/splat/splatCloudMode.js';
import { AUTOHIDE_MS, TOOLBAR_DEFAULTS, loadToolbar } from '#utils/toolbarState.js';
import { keepInBounds, rootOf } from './appToolbarMove.js';
import { bootAutohide, reveal } from './appToolbarHide.js';
import { handlers } from './appToolbarActions.js';
import { adopt, placeOverflow } from './appToolbarSlot.js';
import { fitOverflow, watchOverflow } from './appToolbarOverflow.js';
import { toolbarTemplate } from './appToolbarTemplate.js';

export { selectTool } from './appToolbarActions.js';

/**
 * Restore `ui.toolbar`, take the popover content, and watch pointer input,
 * outside presses (close the popover), and resizes (re-clamp, refit).
 * @param {any} host
 */
function boot(host) {
  adopt(host);
  Object.assign(host, loadToolbar(host));
  const stopHide = bootAutohide(host);
  const stopFit = watchOverflow(host);
  const win = host.ownerDocument.defaultView ?? globalThis;
  const onResize = () => keepInBounds(host);
  const onPress = (/** @type {PointerEvent} */ e) => {
    if (host.popover && !rootOf(host)?.contains(/** @type {Node} */ (e.target))) host.popover = '';
  };
  win.addEventListener('resize', onResize);
  win.addEventListener('pointerdown', onPress, true);
  return () => {
    stopHide();
    stopFit();
    win.removeEventListener('resize', onResize);
    win.removeEventListener('pointerdown', onPress, true);
  };
}

export default define({
  tag: 'app-toolbar',
  /** Bar left edge in the mount, CSS px; below 0 is docked (centred). */
  x: { value: TOOLBAR_DEFAULTS.x, connect: boot },
  y: TOOLBAR_DEFAULTS.y,
  /** Hide after `idleMs` with no pointer input (Req 2.3); persisted. */
  autohide: { value: TOOLBAR_DEFAULTS.autohide, observe: (host) => reveal(host) },
  idleMs: AUTOHIDE_MS,
  /** False while autohidden. */
  shown: true,
  dragging: false,
  /** Key of the open popover (`spawn`, or `more` for the Toolbar_Overflow), '' when closed. */
  popover: '',
  /** Space-separated keys of the controls in the Toolbar_Overflow ('' = all on the row). */
  overflow: '',
  /** Key of the button holding the roving tab stop ('' = the first). */
  focusKey: '',
  /** Active Tool id (a TOOL_IDS id), mirrored from `trapTool`. */
  tool: DEFAULT_TOOL,
  paused: false,
  audio: false,
  drawerOpen: false,
  /** True while the Hide_All_Toggle hides the panels (Req 3.14). */
  panelsHidden: false,
  /** Shows the Fullscreen_Toggle; the page sets it from `fullscreenApi` (Req 25.1, 25.2). */
  fullscreenSupported: false,
  /** True while the page is in fullscreen (the Fullscreen_Toggle face, Req 25.5, 25.6). */
  fullscreen: false,
  /** The Cloud_Mode drawn (the `clouds` button face, Req 30.24); the page mirrors it in. */
  cloudMode: DEFAULT_CLOUD_MODE,
  /** Id of the drawer the developer button opens (its `aria-controls`). */
  drawer: '',
  /** A `createTrapTool()` instance; one is created on connect when unset. */
  trapTool: {
    value: null,
    connect: (host) => {
      if (!host.trapTool) host.trapTool = createTrapTool();
    },
    observe: (host, tt) => {
      if (tt) host.tool = tt.tool().id;
    },
  },
  render: {
    value: (host) => toolbarTemplate(host, handlers),
    shadow: false,
    observe(host) {
      adopt(host);
      placeOverflow(host);
      fitOverflow(host);
      keepInBounds(host);
    },
  },
});
