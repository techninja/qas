/**
 * The Panels_Menu Toolbar item (canvas-first-ui task 29.3; Req 40.5, 40.7;
 * design §33), kept beside toolbarItems.js, which is at its 150-line limit,
 * and the pure model of the menu's entries. Pure.
 *
 * The item is a `popover` shown only while a Floating_Panel is closed
 * (`requires: 'panelsClosed'`, a ToolbarView flag the page mirrors in), so
 * the row is unchanged until there is a panel to reopen. It follows the
 * Hide_All_Toggle (`panels`) on the row and in the "more" menu, and ranks
 * right after it in `OVERFLOW_ORDER` (appToolbarOverflowKeys.js). Its
 * popover (`#toolbarPanes`) holds the page's `<div data-tb-popover="panes">`,
 * which `sandboxPanelsMenu.js` fills with one entry per panel.
 * @module utils/toolbarPanes
 */

/** The item key, also its popover key. */
export const PANES_KEY = 'panes';
/** Id of the Panels_Menu popover (`aria-controls` of the item). */
export const PANES_ID = 'toolbarPanes';

/** @type {Readonly<import('./toolbarItems.js').ToolbarItem>} */
export const PANES_ITEM = Object.freeze({
  key: PANES_KEY,
  kind: 'popover',
  icon: 'panels-menu',
  label: 'Panels menu: reopen a closed panel',
  requires: 'panelsClosed',
});

/** @typedef {{ panelId: string, label: string, icon?: string, closed?: boolean }} PanelInfo */
/**
 * @typedef {{ id: string, label: string, icon: string, closed: boolean, pressed: boolean,
 *   hint: 'Reopen' | 'Close' }} PaneEntry
 */

/**
 * The Panels_Menu entries: one per panel, in the given order, each a toggle
 * pressed while its panel shows, with the panel's icon (`handle` when it has
 * none). Activating it reopens a closed panel (as a `window`) or closes a
 * shown one; `hint` names that action.
 * @param {readonly PanelInfo[]} panels
 * @returns {PaneEntry[]}
 */
export const paneEntries = (panels) =>
  panels.map(({ panelId, label, icon, closed }) => ({
    id: panelId,
    label,
    icon: icon || 'handle',
    closed: closed === true,
    pressed: closed !== true,
    hint: closed === true ? 'Reopen' : 'Close',
  }));
