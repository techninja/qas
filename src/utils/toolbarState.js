/**
 * Toolbar state model (Requirement 2, 17.2, 38.2): the persisted `ui.toolbar`
 * record `{ x, y, autohide, labels? }` (design § Persisted UI state; `labels`
 * is the Toolbar_Labels setting, absent until the user sets it), the autohide
 * timing, the reveal zone, tap detection, and the roving-focus key map.
 *
 * Pure apart from `loadToolbar` / `saveToolbar`, which go through
 * `utils/uiPersist.js` and so never throw.
 * @module utils/toolbarState
 */
import { uiGet, uiSet } from '#utils/uiPersist.js';
import { clampPanelPos } from '#utils/panelState.js';

/** @typedef {{ x: number, y: number, autohide: boolean, labels?: boolean | null }} ToolbarRecord */
/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ left: number, top: number, right: number, bottom: number }} Box */
/** @typedef {import('#utils/uiPersist.js').UiStorage} UiStorage */

/** uiPersist record name: the record is `ui.toolbar`. */
export const TOOLBAR_KEY = 'toolbar';

/**
 * `x` below 0 means docked: centred on the top edge (Req 2.1). It is a number,
 * not null, because `uiGet` keeps a stored field only when it has the
 * default's type, so a null default would discard every stored position.
 */
export const DOCKED_X = -1;

/** First-load record: docked at the top edge, autohide on (Req 2.1, 2.3). */
export const TOOLBAR_DEFAULTS = /** @type {Readonly<ToolbarRecord>} */ (
  Object.freeze({ x: DOCKED_X, y: 8, autohide: true })
);

/** Idle interval in ms with no pointer input before the bar hides (Req 2.3). */
export const AUTOHIDE_MS = 4000;
/** Fade duration in ms of the hide and show transition (app-toolbar.css). */
export const FADE_MS = 200;
/** A hidden bar reappears when the pointer comes this close (CSS px) to it or to the top edge (Req 2.4). */
export const REVEAL_PX = 48;
/** A press that moves at most this far (CSS px) before release is a tap. */
export const TAP_SLOP_PX = 10;
/** Arrow-key nudge of the move handle in CSS px; Shift multiplies it by `NUDGE_FAST`. */
export const NUDGE_PX = 10;
export const NUDGE_FAST = 5;

/** @param {number} x */
export const isDocked = (x) => !(x >= 0);

/**
 * The persisted record (Req 2.6). Missing, corrupt, or wrong-typed fields
 * fall back one by one to `defaults`.
 * @param {ToolbarRecord} [defaults]
 * @param {UiStorage | null} [storage] - Defaults to the page's local storage.
 * @returns {ToolbarRecord}
 */
export function loadToolbar(defaults = TOOLBAR_DEFAULTS, storage) {
  const { x, y, autohide } = defaults;
  return uiGet(TOOLBAR_KEY, { x, y, autohide: Boolean(autohide) }, storage);
}

/**
 * The stored Toolbar_Labels setting (`ui.toolbar.labels`, Req 38.2): true or
 * false once the user has set it, else null (the Primary_Pointer default).
 * @param {UiStorage | null} [storage]
 * @returns {boolean | null}
 */
export function loadLabels(storage) {
  const rec = uiGet(TOOLBAR_KEY, /** @type {unknown} */ (undefined), storage);
  const v = rec !== null && typeof rec === 'object' ? /** @type {any} */ (rec).labels : null;
  return typeof v === 'boolean' ? v : null;
}
/**
 * Persist the position, the autohide flag (Req 2.6), and a set Toolbar_Labels
 * setting (Req 38.2; a null `labels` is left out). Never throws.
 * @param {ToolbarRecord} rec - Extra fields are ignored.
 * @param {UiStorage | null} [storage]
 * @returns {boolean} True when the record was stored.
 */
export function saveToolbar(rec, storage) {
  const out = { x: rec.x, y: rec.y, autohide: Boolean(rec.autohide) };
  const labels = typeof rec.labels === 'boolean' ? { labels: rec.labels } : {};
  return uiSet(TOOLBAR_KEY, { ...out, ...labels }, storage);
}

/**
 * Clamp the bar's top-left corner inside `bounds` (Req 2.2). A docked bar
 * keeps `DOCKED_X` and only its `y` is clamped (it is centred by CSS).
 * @param {number} x @param {number} y
 * @param {{ width: number, height: number }} size - Bar box.
 * @param {{ width: number, height: number }} bounds - Mount (canvas) box.
 * @returns {Point}
 */
export function placeToolbar(x, y, size, bounds) {
  const p = clampPanelPos(isDocked(x) ? 0 : x, y, size, bounds);
  return { x: isDocked(x) ? DOCKED_X : p.x, y: p.y };
}

/**
 * True when `p` is within `margin` of the bar box or of the mount's top edge
 * (the docking edge), so moving the pointer there reveals a hidden bar.
 * @param {Point} p @param {Box} bar @param {Box} mount @param {number} [margin]
 */
export function inRevealZone(p, bar, mount, margin = REVEAL_PX) {
  const near = (v, lo, hi) => v >= lo - margin && v <= hi + margin;
  const nearBar = near(p.x, bar.left, bar.right) && near(p.y, bar.top, bar.bottom);
  const nearEdge =
    p.x >= mount.left && p.x <= mount.right && p.y >= mount.top && p.y <= mount.top + margin;
  return nearBar || nearEdge;
}

/**
 * True when a press from `down` released at `up` moved at most `slop`.
 * @param {Point} down @param {Point} up @param {number} [slop]
 */
export const isTap = (down, up, slop = TAP_SLOP_PX) =>
  Math.hypot(up.x - down.x, up.y - down.y) <= slop;

/** @type {Record<string, number>} */
const STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Roving focus (Req 17.2): the index the `key` press moves focus to from
 * index `i` of `n` items, wrapping at the ends; Home and End jump to the
 * first and last. -1 for a key that does not move focus.
 * @param {number} i @param {string} key @param {number} n
 */
export function roveIndex(i, key, n) {
  if (!(n > 0)) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  const d = STEP[key];
  return d ? (((i + d) % n) + n) % n : -1;
}
