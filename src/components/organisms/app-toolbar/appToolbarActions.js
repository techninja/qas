/**
 * `<app-toolbar>` event handlers (split from app-toolbar.js): item clicks, Tool selection (and
 * the Place_Tool's palette, `toolPopover`), the popover, Toolbar_Overflow, autohide, Labels,
 * roving focus, the Tool_Chip and grip, and the movement and autohide hooks the template binds.
 * @module components/organisms/app-toolbar/appToolbarActions
 */
import { dispatch } from 'hybrids';
import { roveIndex } from '#utils/toolbarState.js';
import { ITEM_BY_KEY, toolbarFace } from '#utils/toolbarItems.js';
import { toolPopover } from '#utils/toolbarPlace.js';
import {
  onDragEnd,
  onDragMove,
  onDragStart,
  onHandleKey,
  persist,
  rootOf,
} from './appToolbarMove.js';
import { onEnter, onFocusIn, onFocusOut, onLeave, showBar } from './appToolbarHide.js';
import { toggleLabels } from './appToolbarLabels.js';
import { MORE_KEY } from './appToolbarOverflow.js';

/** The `toolbar-action` a Tool_Chip tap fires; the page runs `chipTap` (appToolbarChip.js). */
export const CHIP_ACTION = 'default-tool';

/** @typedef {import('#utils/toolbarItems.js').ToolbarItem} ToolbarItem */

/**
 * Make `id` (a TOOL_IDS id) the active Tool through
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
 * @param {boolean} [refocus] - Focus its opener: its item on the row, else the
 *   more button (the overflow's, or an overflowed About_Sheet's or Panels_Menu's).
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
 * Select a Tool (and open or close the Element_Palette), or fire `toolbar-action` `{ action }`
 * (after toggling the popover, autohide, or the labels for those items).
 * @param {any} host @param {ToolbarItem} it
 */
function run(host, it) {
  if (it.kind === 'tool') return void (selectTool(host, it.key) && toolPopover(host, it.key));
  if (it.kind === 'popover') host.popover = host.popover === it.key ? '' : it.key;
  if (it.key === 'autohide') {
    host.autohide = !host.autohide;
    persist(host);
  }
  if (it.key === 'labels') toggleLabels(host);
  dispatch(host, 'toolbar-action', { bubbles: true, detail: { action: it.key } });
}

/**
 * Run one item; disabled items do nothing. An item of any kind chosen from
 * the open Toolbar_Overflow closes it (unless it opened its own popover) and
 * leaves focus on the more button, so the menu never stays open over the
 * Developer_Drawer (Req 38.7).
 * @param {any} host @param {ToolbarItem} it
 */
export function activate(host, it) {
  if (toolbarFace(it, host).disabled) return;
  const fromMore = host.popover === MORE_KEY && host.overflow.split(' ').includes(it.key);
  run(host, it);
  if (!fromMore) return;
  if (host.popover === MORE_KEY) host.popover = ''; // an overflowed brand or panes opened its own
  const more = rootOf(host)?.querySelector('[data-tb-more-btn]');
  /** @type {HTMLElement | null | undefined} */ (more)?.focus();
}

/** @type {import('./appToolbarTemplate.js').Handlers} */
export const handlers = {
  click: (host, e) => {
    const it = ITEM_BY_KEY[e.currentTarget.dataset.toolbarItem];
    if (it) activate(host, it);
  },
  more: (host, e) => toggleMore(host, e.detail === 0),
  /** Tool_Chip tap (Req 38.17, 38.18): the page decides through `chipTap`. */
  chip: (host) =>
    dispatch(host, 'toolbar-action', { bubbles: true, detail: { action: CHIP_ACTION } }),
  /** Toolbar_Handle grip (Req 38.6). */
  grip: (host) => showBar(host),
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
