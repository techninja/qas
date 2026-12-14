/**
 * The Toolbar's Default_Tools (Req 4.1, 16.1) in display order, and the pure
 * `toolbarFace`: each one's icon, accessible name, and ARIA state.
 *
 * Kinds:
 * - `tool`    a selectable Tool (a TOOL_IDS id in `#sim/trapTool.js`), `aria-pressed` while
 *             active (Req 4.3, 4.5); a TOOL_POPOVERS Tool also opens its palette (`aria-expanded`).
 * - `action`  a button firing `toolbar-action` with its key; pause, the Fullscreen_Toggle and
 *             the Cloud_Mode button swap icon and name with the state, not `aria-pressed`.
 * - `toggle`  an action whose on/off state is `aria-pressed`.
 * - `popover` an action that also opens the toolbar popover (`aria-expanded`).
 * - `drawer`  an action that opens a drawer (`aria-expanded`).
 * Every `icon` is a key of `UI_ICONS`; `sep` starts a new visual group; `requires` names a
 * ToolbarView flag the item shows only while true (`shownItems`): `fullscreenSupported`, or
 * `panelsClosed` for the Panels_Menu (`toolbarPanes.js`). The Brand_Button leads, then the
 * Interaction_Context items (toolbarContexts.js; toolbarBuild.js, toolbarRadiation.js).
 * @module utils/toolbarItems
 */
import { CLOUD_ICONS, CLOUD_LABELS, cloudFace } from '#utils/toolbarClouds.js';
import { PANES_ITEM } from '#utils/toolbarPanes.js';
import { BUILD_ITEMS, buildFace, toolPopoverId } from '#utils/toolbarBuild.js';
import { RADIATION_ITEMS, radiationFace } from '#utils/toolbarRadiation.js';
import { AUDIO_ITEM, audioFace } from '#utils/toolbarAudio.js';

export { CLOUD_ICONS, CLOUD_LABELS };

/** @typedef {'tool' | 'action' | 'toggle' | 'popover' | 'drawer'} ItemKind */
/**
 * @typedef {{ key: string, kind: ItemKind, icon: string, label: string, sep?: boolean,
 *   requires?: 'fullscreenSupported' | 'panelsClosed' }} ToolbarItem
 */
/**
 * `panelsHidden` is the Hide_All_Toggle state (Req 3.14), `panelsClosed` true while a panel
 * is closed (Req 40.5); `fullscreen(Supported)` the Fullscreen_Toggle state (Req 25);
 * `cloudMode` the Cloud_Mode drawn (Req 31.25; absent or unknown: Combined); `labels` whether
 * the Toolbar_Labels show (Req 38.1); `defaultTool` and `element` feed the Tool_Chip;
 * `canUndo` enables Edit_Undo (task 30.2); `cloudsWhy` disables Cloud_Mode (Req 41.2) and
 * `radiationWhy` the Radiation Tools; `audioArmed` gives Audio its armed face (toolbarAudio.js).
 * @typedef {{ tool: string, audio: boolean, paused: boolean, autohide: boolean,
 *   popover: string, drawerOpen: boolean, panelsHidden?: boolean, fullscreen?: boolean,
 *   fullscreenSupported?: boolean, cloudMode?: string, labels?: boolean, canUndo?: boolean,
 *   defaultTool?: string, element?: string, panelsClosed?: boolean,
 *   cloudsWhy?: string, audioArmed?: boolean, radiationWhy?: string }} ToolbarView
 */
/**
 * @typedef {{ icon: string, label: string, pressed?: boolean, expanded?: boolean,
 *   disabled: boolean, armed?: boolean }} ItemFace
 */

/** @type {readonly ToolbarItem[]} */
export const TOOLBAR_ITEMS = Object.freeze(
  /** @type {ToolbarItem[]} */ ([
    { key: 'brand', kind: 'popover', icon: 'brand', label: 'About Quantum Atomic Sandbox' },
    { key: 'explore', kind: 'tool', icon: 'explore', label: 'Explore: tap to select, drag to pan' },
    { key: 'fit', kind: 'action', icon: 'fit', label: 'Fit view: show the whole stage' },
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
    ...BUILD_ITEMS,
    ...RADIATION_ITEMS,
    { key: 'lab', kind: 'action', icon: 'lab', label: 'Lab experiments', sep: true },
    { key: 'hot', kind: 'action', icon: 'hot', label: 'Heat the bath', sep: true },
    { key: 'cold', kind: 'action', icon: 'cold', label: 'Cool the bath to room temperature' },
    { key: 'spark', kind: 'action', icon: 'spark', label: 'Spark ignition' },
    { key: 'reset', kind: 'action', icon: 'reset', label: 'Reset the scene', sep: true },
    { key: 'clear', kind: 'action', icon: 'clear', label: 'Clear the field' },
    AUDIO_ITEM, // off, armed (the Audio_Arm), or sounding: toolbarAudio.js
    { key: 'pause', kind: 'action', icon: 'pause', label: 'Pause' },
    { key: 'step', kind: 'action', icon: 'step', label: 'Step one frame' },
    { key: 'developer', kind: 'drawer', icon: 'developer', label: 'Developer drawer', sep: true },
    { key: 'clouds', kind: 'action', icon: 'clouds-combined', label: CLOUD_LABELS.combined },
    { key: 'panels', kind: 'toggle', icon: 'panels-shown', label: 'Hide all panels (H)' },
    PANES_ITEM,
    {
      key: 'fullscreen',
      kind: 'action',
      icon: 'fullscreen-enter',
      label: 'Enter fullscreen',
      requires: 'fullscreenSupported',
    },
    { key: 'labels', kind: 'toggle', icon: 'labels', label: 'Toolbar labels' },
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
export const shownItems = (v) =>
  TOOLBAR_ITEMS.filter((it) => !it.requires || v[it.requires] === true);

/**
 * Each toggle's ToolbarView flag and its icons on and off: the Hide_All_Toggle
 * is pressed while the panels hide (Req 3.14), the Labels toggle while labels show.
 * @type {Readonly<Record<string, [keyof ToolbarView, string, string]>>}
 */
const TOGGLES = Object.freeze({
  autohide: ['autohide', 'autohide-on', 'autohide-off'],
  labels: ['labels', 'labels', 'labels'],
  panels: ['panelsHidden', 'panels-hidden', 'panels-shown'],
});

/**
 * Icon, accessible name, and ARIA state of `item` in toolbar state `v`.
 * `pressed` is set for `tool` and `toggle` items, `expanded` for `popover`
 * and `drawer` items and the Place_Tool; both stay undefined otherwise.
 * @param {ToolbarItem} item @param {ToolbarView} v @returns {ItemFace}
 */
export function toolbarFace(item, v) {
  /** @type {ItemFace} */
  const f = { icon: item.icon, label: item.label, disabled: false };
  if (item.kind === 'tool') f.pressed = v.tool === item.key;
  if (item.kind === 'popover' || toolPopoverId(item.key)) f.expanded = v.popover === item.key;
  if (item.kind === 'drawer') f.expanded = Boolean(v.drawerOpen);
  const [flag, on, off] = TOGGLES[item.key] ?? [];
  if (flag) return { ...f, pressed: Boolean(v[flag]), icon: v[flag] ? on : off };
  switch (item.key) {
    case 'pause':
      return { ...f, icon: v.paused ? 'play' : 'pause', label: v.paused ? 'Play' : 'Pause' };
    case 'fullscreen':
      return v.fullscreen ? { ...f, icon: 'fullscreen-exit', label: 'Exit fullscreen' } : f;
    case 'clouds':
      return { ...f, ...cloudFace(v.cloudMode, v.cloudsWhy) };
    case 'step':
      return v.paused ? f : { ...f, disabled: true, label: `${item.label} (pause first)` };
    default: // the Build, Radiation, and Audio faces (toolbarBuild.js, -Radiation.js, -Audio.js)
      return radiationFace(buildFace(audioFace(f, item.key, v), item.key, v), item.key, v);
  }
}
