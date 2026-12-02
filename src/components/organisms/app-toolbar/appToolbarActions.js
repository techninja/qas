/**
 * `<app-toolbar>` event handlers (split from app-toolbar.js): item clicks,
 * Tool selection, the popover, Toolbar_Overflow, and autohide toggles,
 * roving focus, and the movement and autohide hooks the template binds.
 * @module components/organisms/app-toolbar/appToolbarActions
 */
import { dispatch } from 'hybrids';
import { roveIndex } from '#utils/toolbarState.js';
import { ITEM_BY_KEY, toolbarFace } from '#utils/toolbarItems.js';
import {
  onDragEnd,
  onDragMove,
  onDragStart,
  onHandleKey,
  persist,
  rootOf,
} from './appToolbarMove.js';
import { onEnter, onFocusIn, onFocusOut, onLeave } from './appToolbarHide.js';
import { MORE_KEY } from './appToolbarOverflow.js';

/** @typedef {import('#utils/toolbarItems.js').ToolbarItem} ToolbarItem */

/**
 * Make `id` (a grab Tool or the Slingshot) the active Tool through
 * `trapTool.selectTool` (Req 4.3) and fire `toolchange` `{ tool }`.
 * @param {any} host @param {string} id
 * @returns {boolean} false, with nothing changed, when `trapTool` refuses the id
 */
export function selectTool(host, id) {
  if (!host.trapTool?.selectTool(id)) return false;
  host.tool = id;
  dispatch(host, 'toolchange', { bubbles: true, detail: { tool: id } });
  return true;
}

/**
 * Close the open popover.
 * @param {any} host
 * @param {boolean} [refocus] - Focus its opener: the spawn button on the row,
 *   else the more button (the overflow's, or an overflowed spawn's).
 */
export function closePopover(host, refocus = false) {
  const key = host.popover;
  host.popover = '';
  if (!refocus) return;
  const root = rootOf(host);
  const opener =
    root?.querySelector(`.tb-tools [data-toolbar-item="${key}"]`) ??
    root?.querySelector('[data-tb-more-btn]');
  opener?.focus();
}

/**
 * Open or close the Toolbar_Overflow (Req 29.2). Opened from the keyboard
 * (a click with no pointer detail), focus moves to its tab stop.
 * @param {any} host @param {boolean} [focusIn]
 */
export function toggleMore(host, focusIn = false) {
  const open = host.popover !== MORE_KEY;
  host.popover = open ? MORE_KEY : '';
  const box = /** @type {HTMLElement | null} */ (rootOf(host)?.querySelector('[data-tb-more]'));
  if (!open || !focusIn || !box) return;
  box.hidden = false; // Rendered hidden=false in this task's render flush; focus needs it now.
  const first = box.querySelector('[tabindex="0"]') ?? box.querySelector('[data-toolbar-item]');
  /** @type {HTMLElement | null} */ (first)?.focus();
}

/**
 * Run one item: select a Tool, or fire `toolbar-action` `{ action }` (after
 * toggling the popover or autohide for those items). Disabled items do nothing.
 * @param {any} host @param {ToolbarItem} it
 */
export function activate(host, it) {
  if (it.kind === 'tool') return void selectTool(host, it.key);
  if (toolbarFace(it, host).disabled) return;
  if (it.kind === 'popover') {
    host.popover = host.popover === it.key ? '' : it.key;
    // Opened from the overflow, which now closes: keep focus on a shown opener.
    const more = rootOf(host)?.querySelector('[data-tb-more-btn]');
    if (host.overflow.split(' ').includes(it.key)) more?.focus();
  }
  if (it.key === 'autohide') {
    host.autohide = !host.autohide;
    persist(host);
  }
  dispatch(host, 'toolbar-action', { bubbles: true, detail: { action: it.key } });
}

/** @type {import('./appToolbarTemplate.js').Handlers} */
export const handlers = {
  click: (host, e) => {
    const it = ITEM_BY_KEY[e.currentTarget.dataset.toolbarItem];
    if (it) activate(host, it);
  },
  more: (host, e) => toggleMore(host, e.detail === 0),
  /**
   * Arrow keys, Home, and End move the roving tab stop (Req 17.2) among the
   * buttons of the group they are pressed in: the row (the more button
   * included) or the overflow popover (Req 29.5).
   */
  rove: (host, e) => {
    const btns = [...e.currentTarget.querySelectorAll('[data-toolbar-item], [data-tb-more-btn]')];
    const i = btns.indexOf(e.target);
    const n = i < 0 ? -1 : roveIndex(i, e.key, btns.length);
    if (n < 0) return;
    e.preventDefault();
    host.focusKey = btns[n].dataset.toolbarItem ?? MORE_KEY;
    btns[n].focus();
  },
  key: (host, e) => {
    if (e.key !== 'Escape' || !host.popover) return;
    e.preventDefault();
    closePopover(host, true);
  },
  focusin: (host, e) => {
    const d = e.target?.dataset;
    const k = d?.toolbarItem ?? (d && 'tbMoreBtn' in d ? MORE_KEY : '');
    if (k) host.focusKey = k;
    onFocusIn(host);
  },
  focusout: onFocusOut,
  enter: onEnter,
  leave: onLeave,
  dragStart: onDragStart,
  dragMove: onDragMove,
  dragEnd: onDragEnd,
  handleKey: onHandleKey,
};
