/**
 * Developer_Drawer organism (Requirement 15): the slide-out drawer on the
 * left of the canvas that holds the developer controls moved out of the
 * default view. Closed by default; the toolbar's developer button opens and
 * closes it, and the open state persists as `ui.drawer` `{ open }`.
 *
 *   <app-toolbar drawer="developerDrawer">…</app-toolbar>
 *   <developer-drawer id="developerDrawer">
 *     <details class="dd-section" data-dd-section="bath">…</details>
 *   </developer-drawer>
 *
 * - Content: the kernel sections the drawer renders (physics-controls with
 *   the preset selector, thermo-readout, thermo-plot; developerDrawerTemplate.js),
 *   then the host's own sections (developerDrawerSlot.js).
 * - Closed, the drawer panel is `hidden`: every control in it is hidden
 *   (Req 15.3) but stays in the document, so the page bindings and the
 *   controls' Command_Channel and Snapshot reads are unchanged (Req 15.5).
 *   Opening and closing only shows and hides it (Req 15.4).
 * - Keyboard: opening moves focus to the drawer; Escape inside it, or the
 *   close button, closes it and returns focus to its opener, the element
 *   whose `aria-controls` names this drawer (the toolbar's developer button),
 *   or, while that sits hidden in the Toolbar_Overflow, to the More button
 *   (developerDrawerFocus.js, task 31.1).
 * - Fires `toggle` `{ open }` on every change, as a `<details>` does, so the
 *   toolbar binding (sandboxEventsToolbar.js) mirrors either.
 * Light DOM, styled by developer-drawer.css.
 * @module components/organisms/developer-drawer
 */
import { define, dispatch } from 'hybrids';
import { uiGet, uiSet } from '#utils/uiPersist.js';
import { adopt } from './developerDrawerSlot.js';
import { drawerTemplate } from './developerDrawerTemplate.js';
import { focusTarget } from './developerDrawerFocus.js';

/** uiPersist record name: `ui.drawer`. */
export const DRAWER_KEY = 'drawer';

/** @typedef {HTMLElement & { open: boolean }} DrawerHost */
/** @typedef {import('#utils/uiPersist.js').UiStorage} UiStorage */

/**
 * The persisted `ui.drawer` record; closed when absent or corrupt.
 * @param {UiStorage | null} [storage]
 * @returns {{ open: boolean }}
 */
export const loadDrawer = (storage) => uiGet(DRAWER_KEY, { open: false }, storage);

/**
 * The control that opens `host`: the element whose `aria-controls` is its id.
 * @param {DrawerHost} host
 * @returns {HTMLElement | null}
 */
export function openerOf(host) {
  if (!host.id) return null;
  return host.ownerDocument.querySelector(`[aria-controls="${CSS.escape(host.id)}"]`);
}

/** Focus the opener, or the More button while the opener is hidden in it. @param {DrawerHost} host */
const refocus = (host) => focusTarget(openerOf(host))?.focus();

/**
 * Close the drawer and return focus to its opener.
 * @param {DrawerHost} host
 */
export function closeDrawer(host) {
  host.open = false;
  refocus(host);
}

/** @type {import('./developerDrawerTemplate.js').Handlers} */
const handlers = {
  /** Escape closes; it stops here so page shortcuts do not also run. */
  key: (host, /** @type {KeyboardEvent} */ e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closeDrawer(host);
  },
  close: (host) => closeDrawer(host),
};

/**
 * Persist, move focus, and announce a user open or close. The first call
 * carries the restored value (`last` undefined) and only sets it.
 * @param {DrawerHost} host @param {boolean} open @param {boolean | undefined} last
 */
function onOpenChange(host, open, last) {
  if (last === undefined) return;
  uiSet(DRAWER_KEY, { open });
  if (open) {
    // After this flush has rendered the panel visible.
    queueMicrotask(() => host.querySelector('[data-dd-root]')?.focus({ preventScroll: true }));
  } else if (host.contains(host.ownerDocument.activeElement)) {
    refocus(host);
  }
  dispatch(host, 'toggle', { detail: { open } });
}

/** @type {import('hybrids').Component<DrawerHost>} */
export default define({
  tag: 'developer-drawer',
  open: {
    value: false,
    reflect: true,
    connect: (host) => {
      host.open = loadDrawer().open;
      adopt(host);
    },
    observe: onOpenChange,
  },
  render: {
    value: (host) => drawerTemplate(host, handlers),
    shadow: false,
    observe: (host) => adopt(host),
  },
});
