/**
 * The Toolbar's Default_Tools (Requirement 4.1, 16.1) in display order, and
 * the pure `toolbarFace` that gives each one its icon, accessible name, and
 * ARIA state for the current toolbar state.
 *
 * Kinds:
 * - `tool`    a selectable Tool (a TOOL_IDS id in `#sim/trapTool.js`: the
 *             grab Tools, the Force_Hand included (task 19.17), and the
 *             Slingshot, task 19.5); the active one is `aria-pressed`
 *             (Req 4.3, 4.5).
 * - `action`  a button that fires `toolbar-action` with its key. Pause, the
 *             Fullscreen_Toggle and the Cloud_Mode button (`clouds`, task
 *             21.5) swap their icon and accessible name with the state
 *             instead of using `aria-pressed` (a toggle's name stays fixed,
 *             Req 25.5, 25.6).
 * - `toggle`  an action whose on/off state is `aria-pressed`.
 * - `popover` an action that also opens the toolbar popover (`aria-expanded`).
 * - `drawer`  an action that opens a drawer (`aria-expanded`).
 *
 * Every `icon` is a key of `UI_ICONS` (`#utils/uiIcons.js`). `sep` starts a
 * new visual group. `requires` names a ToolbarView flag the item shows only
 * when true (`shownItems`): the Fullscreen_Toggle needs `fullscreenSupported`.
 * @module utils/toolbarItems
 */
import { cloudModeOf } from '#sim/splat/splatCloudMode.js';

/** @typedef {'tool' | 'action' | 'toggle' | 'popover' | 'drawer'} ItemKind */
/**
 * @typedef {{ key: string, kind: ItemKind, icon: string, label: string, sep?: boolean,
 *   requires?: 'fullscreenSupported' }} ToolbarItem
 */
/**
 * `panelsHidden` is the Hide_All_Toggle state (Req 3.14, 3.15); `fullscreen`
 * and `fullscreenSupported` are the Fullscreen_Toggle state (Req 25);
 * `cloudMode` is the Cloud_Mode drawn (Req 31.25; absent or unknown: Combined).
 * @typedef {{ tool: string, audio: boolean, paused: boolean, autohide: boolean,
 *   popover: string, drawerOpen: boolean, panelsHidden?: boolean, fullscreen?: boolean,
 *   fullscreenSupported?: boolean, cloudMode?: string }} ToolbarView
 */
/**
 * @typedef {{ icon: string, label: string, pressed?: boolean, expanded?: boolean,
 *   disabled: boolean }} ItemFace
 */

/**
 * Faces of the Cloud_Mode button (tasks 21.5, 23.5; Req 30.24, 31.25): its icon shows the mode
 * drawn and its name the mode and the next in the cycle (splatCloudMode.js `CLOUD_CYCLE`).
 */
export const CLOUD_LABELS = Object.freeze({
  combined: 'Cloud mode: Combined (switch to Orbitals)',
  orbitals: 'Cloud mode: Orbitals (switch to Density)',
  density: 'Cloud mode: Density (switch to Combined)',
});
/** Icon of the Cloud_Mode button by the mode drawn (`UI_ICONS` keys). */
export const CLOUD_ICONS = Object.freeze({
  combined: 'clouds-combined',
  orbitals: 'clouds-orbitals',
  density: 'clouds-density',
});

/** @type {readonly ToolbarItem[]} */
export const TOOLBAR_ITEMS = Object.freeze(
  /** @type {ToolbarItem[]} */ ([
    { key: 'tweezer', kind: 'tool', icon: 'tweezer', label: 'Optical tweezer: gentle grab' },
    { key: 'afm', kind: 'tool', icon: 'afm', label: 'AFM tip: strong grab that can break bonds' },
    {
      key: 'hand',
      kind: 'tool',
      icon: 'hand',
      label: 'Force hand: a sandbox force, not a real instrument; drags atoms 1:1 and tears bonds',
    },
    {
      key: 'slingshot',
      kind: 'tool',
      icon: 'slingshot',
      label: 'Slingshot: drag an atom to pull back, release to fire it',
    },
    { key: 'lab', kind: 'action', icon: 'lab', label: 'Lab experiments', sep: true },
    { key: 'spawn', kind: 'popover', icon: 'spawn', label: 'Spawn atoms' },
    { key: 'hot', kind: 'action', icon: 'hot', label: 'Heat the bath', sep: true },
    { key: 'cold', kind: 'action', icon: 'cold', label: 'Cool the bath to room temperature' },
    { key: 'spark', kind: 'action', icon: 'spark', label: 'Spark ignition' },
    { key: 'reset', kind: 'action', icon: 'reset', label: 'Reset the scene', sep: true },
    { key: 'clear', kind: 'action', icon: 'clear', label: 'Clear the field' },
    { key: 'audio', kind: 'toggle', icon: 'audio-off', label: 'Audio', sep: true },
    { key: 'pause', kind: 'action', icon: 'pause', label: 'Pause' },
    { key: 'step', kind: 'action', icon: 'step', label: 'Step one frame' },
    { key: 'developer', kind: 'drawer', icon: 'developer', label: 'Developer drawer', sep: true },
    { key: 'clouds', kind: 'action', icon: 'clouds-combined', label: CLOUD_LABELS.combined },
    { key: 'panels', kind: 'toggle', icon: 'panels-shown', label: 'Hide all panels (H)' },
    {
      key: 'fullscreen',
      kind: 'action',
      icon: 'fullscreen-enter',
      label: 'Enter fullscreen',
      requires: 'fullscreenSupported',
    },
    { key: 'autohide', kind: 'toggle', icon: 'autohide-off', label: 'Autohide toolbar' },
  ]),
);

/** The items that are buttons, in roving-focus order: every item since the Slingshot hint became a Tool. */
export const TOOLBAR_BUTTONS = TOOLBAR_ITEMS;

/** @type {Readonly<Record<string, ToolbarItem>>} */
export const ITEM_BY_KEY = Object.freeze(Object.fromEntries(TOOLBAR_ITEMS.map((i) => [i.key, i])));

/**
 * The items the Toolbar renders in state `v`, in display order: an item with
 * `requires` only while that flag is true (no Fullscreen_Toggle without the
 * Fullscreen API, Req 25.1, 25.2).
 * @param {Partial<ToolbarView>} v
 * @returns {ToolbarItem[]}
 */
export const shownItems = (v) => TOOLBAR_ITEMS.filter((it) => !it.requires || v[it.requires] === true);

/**
 * Icon, accessible name, and ARIA state of `item` in toolbar state `v`.
 * `pressed` is set for `tool` and `toggle` items, `expanded` for `popover`
 * and `drawer` items; both stay undefined otherwise.
 * @param {ToolbarItem} item @param {ToolbarView} v
 * @returns {ItemFace}
 */
export function toolbarFace(item, v) {
  /** @type {ItemFace} */
  const f = { icon: item.icon, label: item.label, disabled: false };
  if (item.kind === 'tool') f.pressed = v.tool === item.key;
  if (item.kind === 'popover') f.expanded = v.popover === item.key;
  if (item.kind === 'drawer') f.expanded = Boolean(v.drawerOpen);
  switch (item.key) {
    case 'audio':
      return { ...f, pressed: Boolean(v.audio), icon: v.audio ? 'audio-on' : 'audio-off' };
    case 'autohide':
      return { ...f, pressed: Boolean(v.autohide), icon: v.autohide ? 'autohide-on' : 'autohide-off' };
    case 'panels':
      return { ...f, pressed: Boolean(v.panelsHidden), icon: v.panelsHidden ? 'panels-hidden' : 'panels-shown' };
    case 'pause':
      return { ...f, icon: v.paused ? 'play' : 'pause', label: v.paused ? 'Play' : 'Pause' };
    case 'fullscreen':
      return v.fullscreen ? { ...f, icon: 'fullscreen-exit', label: 'Exit fullscreen' } : f;
    case 'clouds': {
      const m = cloudModeOf(v.cloudMode);
      return { ...f, icon: CLOUD_ICONS[m], label: CLOUD_LABELS[m] };
    }
    case 'step':
      return { ...f, disabled: !v.paused, label: v.paused ? item.label : `${item.label} (pause first)` };
    default:
      return f;
  }
}
