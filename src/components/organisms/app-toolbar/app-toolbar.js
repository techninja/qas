/**
 * Toolbar organism (Requirement 2, 4, 16, 17): the movable, autohiding bar
 * docked at the top of the canvas that renders the Default_Tools with
 * Icon_Set glyphs and shows the active Tool.
 *
 *   <app-toolbar drawer="developerDrawer">
 *     <div data-tb-popover="place">…Element_Palette…</div> (also `brand`, `panes`, `source`)
 *   </app-toolbar>
 *
 * - Tools: the Explore_Tool, the grab Tools, and the Slingshot select
 *   through `trapTool.selectTool(id)` (`#sim/trapTool.js`, persisted as
 *   `ui.tool`), are `aria-pressed`, and fire `toolchange` `{ tool }`. They
 *   draw in their Interaction_Context groups (task 29.1, Req 38.9–38.11).
 *   `trapTool` defaults to `createTrapTool()`; assign the pointer's instance
 *   to share it (the page's starts on the Device_Default_Tool).
 * - Actions: every other button fires a bubbling `toolbar-action`
 *   `{ action }`; the page binds them (`#pages/sandbox/sandboxEventsToolbar.js`).
 *   A `popover` item (`brand`, `panes`) also toggles its popover, `autohide` toggles autohide.
 * - Brand_Button (task 29.2, Req 39): the first item toggles the About_Sheet,
 *   a popover holding the `data-tb-popover="brand"` child (appToolbarBrand.js).
 * - State the page mirrors in: `paused`, `audio`, `audioArmed`, `drawerOpen`, `panelsHidden`,
 *   `panelsClosed`, `fullscreen`, `fullscreenSupported` (false omits the Fullscreen_Toggle),
 *   `cloudMode` (the Cloud_Mode face), `cloudsWhy` (why it is disabled, 31.2), `canUndo`,
 *   `radiationWhy` (Radiation off, subatomic 3.13), `cloudChamber` (3.28), `analysisOpen` (13.17).
 * - Position, autohide, and a set Toolbar_Labels setting persist as
 *   `ui.toolbar` `{ x, y, autohide, labels? }`; `x < 0` is docked (centred
 *   on the top edge, the first-load default). The labels show by default
 *   while `pointerFine` is false, a coarse Primary_Pointer (appToolbarLabels.js).
 * - Discoverability (task 29.1, Req 38): a long press shows a button's
 *   tooltip instead of activating it (appToolbarTip.js); while autohidden a
 *   Toolbar_Handle with the Tool_Chip stays (appToolbarChip.js).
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
import { AUTOHIDE_MS, TOOLBAR_DEFAULTS, loadLabels, loadToolbar } from '#utils/toolbarState.js';
import { keepInBounds, rootOf } from './appToolbarMove.js';
import { bootAutohide, reveal } from './appToolbarHide.js';
import { handlers } from './appToolbarActions.js';
import { labelsShown } from './appToolbarLabels.js';
import { bootTip } from './appToolbarTip.js';
import { adopt, placeOverflow } from './appToolbarSlot.js';
import { fitOverflow, watchOverflow } from './appToolbarOverflow.js';
import { toolbarTemplate } from './appToolbarTemplate.js';

export { selectTool } from './appToolbarActions.js';

/**
 * Restore `ui.toolbar`, take the popovers' content, and watch pointer input,
 * long presses, outside presses (close the popover), and resizes (re-clamp,
 * refit).
 * @param {any} host
 */
function boot(host) {
  adopt(host);
  Object.assign(host, loadToolbar(host), { labelsPref: loadLabels() });
  const stopHide = bootAutohide(host);
  const stopFit = watchOverflow(host);
  const stopTip = bootTip(host);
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
    stopTip();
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
  shown: true, // false while autohidden
  dragging: false,
  /** Open popover (`brand`, `panes`, `place`, `source`, `more` the overflow), '' when closed. */
  popover: '',
  /** Space-separated keys of the controls in the Toolbar_Overflow ('' = all on the row). */
  overflow: '',
  /** Key of the button holding the roving tab stop ('' = the first). */
  focusKey: '',
  /** Active Tool id (a TOOL_IDS id), mirrored from `trapTool`. */
  tool: DEFAULT_TOOL,
  /** The Device_Default_Tool the Tool_Chip returns to; the page sets it (Req 28, 38.17). */
  defaultTool: DEFAULT_TOOL,
  element: '', // the Element_Palette's chosen element, on the Tool_Chip with the Place_Tool (30)
  canUndo: false, // Edit_Undo has an edit to undo: the Undo button is enabled (task 30.2)
  /** The Primary_Pointer is fine; the page sets it once (`devicePointer`, Req 28.7). */
  pointerFine: true,
  /** The persisted Toolbar_Labels setting (`ui.toolbar.labels`), null while unset (Req 38.2). */
  labelsPref: null,
  /** True while the Toolbar_Labels show (Req 38.1, 38.2). */
  labels: (host) => labelsShown({ fine: host.pointerFine }, host.labelsPref),
  paused: false,
  audio: false,
  audioArmed: false, // the Audio_Arm waits for the first gesture: the armed face (Req 42.7)
  drawerOpen: false,
  panelsHidden: false, // true while the Hide_All_Toggle hides the panels (Req 3.14)
  /** True while a panel is closed: shows the Panels_Menu item (toolbarPanes.js, Req 40.5). */
  panelsClosed: false,
  fullscreenSupported: false, // shows the Fullscreen_Toggle, from `fullscreenApi` (Req 25.1, 25.2)
  /** True while the page is in fullscreen (the Fullscreen_Toggle face, Req 25.5, 25.6). */
  fullscreen: false,
  cloudMode: DEFAULT_CLOUD_MODE, // the Cloud_Mode drawn: the `clouds` button face (Req 30.24)
  cloudsWhy: '', // why clouds cannot draw, '' while they can: disables `clouds` (Req 41.2)
  radiationWhy: '', // why the Radiation Tools cannot run (layer off): disables them (3.13)
  cloudChamber: false, // the Cloud_Chamber_View is on: the `chamber` toggle is pressed (3.28)
  analysisOpen: false, // the Radiation_Analysis panel is open: `analysis` is pressed (13.17)
  drawer: '', // id of the drawer the developer button opens (its `aria-controls`)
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
