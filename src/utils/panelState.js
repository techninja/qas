/**
 * Floating_Panel state model (Requirement 3): the three Panel_States, the pure
 * `nextPanelState` cycle, the migration of the retired states, position
 * clamping, and the persisted `ui.panel.<id>` record (`{ state, x, y, dock,
 * h }`, design § 6 Panel model rework). The dock side and dock slots are
 * re-exported from `utils/panelDock.js`.
 *
 * Pure apart from `loadPanel` / `savePanel`, which go through
 * `utils/uiPersist.js` and so never throw.
 * @module utils/panelState
 */
import { uiGet, uiSet } from '#utils/uiPersist.js';
import { normalizeDock } from '#utils/panelDock.js';

export { DOCK_SIDES, dockSide, dockSlots, normalizeDock } from '#utils/panelDock.js';

/** @typedef {'bar' | 'window' | 'docked'} PanelState */
/** @typedef {import('#utils/panelDock.js').DockSide} DockSide */
/**
 * `h` is the window height set with the resize grip, in CSS px; 0 fits the
 * window to its content.
 * @typedef {{ state: PanelState, x: number, y: number, dock: DockSide, h: number }} PanelRecord
 */
/** @typedef {import('#utils/uiPersist.js').UiStorage} UiStorage */

/** The Panel_States in cycle order (Req 3.1, 3.2). */
export const PANEL_STATES = /** @type {readonly PanelState[]} */ (
  Object.freeze(['bar', 'window', 'docked'])
);

/** Panel_State used when none is given or a given one is unknown: the minimum. */
export const DEFAULT_PANEL_STATE = /** @type {PanelState} */ ('bar');

/** Retired Panel_States and the state each restores as (Req 3.13). */
export const RETIRED_STATES = Object.freeze({ collapsed: 'bar', tall: 'window' });

/** @param {unknown} s @returns {s is PanelState} */
export const isPanelState = (s) => PANEL_STATES.includes(/** @type {PanelState} */ (s));

/**
 * A stored or given state as a current Panel_State: `collapsed` → `bar`,
 * `tall` → `window`, a current state to itself, anything else to `fallback`.
 * Idempotent (Req 3.13).
 * @param {unknown} s
 * @param {PanelState} [fallback]
 * @returns {PanelState}
 */
export function migratePanelState(s, fallback = DEFAULT_PANEL_STATE) {
  if (isPanelState(s)) return s;
  if (typeof s === 'string' && Object.hasOwn(RETIRED_STATES, s))
    return /** @type {PanelState} */ (RETIRED_STATES[/** @type {'tall'} */ (s)]);
  return isPanelState(fallback) ? fallback : DEFAULT_PANEL_STATE;
}

/** Alias of `migratePanelState`, kept for the component's `state` property. */
export const normalizePanelState = migratePanelState;

/**
 * The Panel_State after `s`: bar → window → docked → bar (Req 3.2). The
 * input is migrated first, so `collapsed` advances as `bar`.
 * @param {unknown} s
 * @returns {PanelState}
 */
export function nextPanelState(s) {
  const i = PANEL_STATES.indexOf(migratePanelState(s));
  return PANEL_STATES[(i + 1) % PANEL_STATES.length];
}

/** @param {number} v @param {number} max */
const fit = (v, max) =>
  Math.min(Math.max(0, Math.round(Number.isFinite(v) ? v : 0)), Math.max(0, Math.floor(max)));

/**
 * Clamp a panel's top-left corner so a `size` panel stays inside `bounds`
 * (Req 3.5). A panel larger than the bounds on an axis pins to 0 there.
 * Non-finite coordinates count as 0. Results are whole pixels.
 * @param {number} x
 * @param {number} y
 * @param {{ width: number, height: number }} size - Panel box.
 * @param {{ width: number, height: number }} bounds - Container box.
 * @returns {{ x: number, y: number }}
 */
export function clampPanelPos(x, y, size, bounds) {
  return { x: fit(x, bounds.width - size.width), y: fit(y, bounds.height - size.height) };
}

/** @param {unknown} h @returns {number} A window height ≥ 0 in whole px. */
const windowHeight = (h) => (typeof h === 'number' && h > 0 ? Math.round(h) : 0);

/** uiPersist record name for a panel id. @param {string} id */
export const panelKey = (id) => `panel.${id}`;

/**
 * Read a panel's persisted record (Req 3.6). Missing, corrupt, or
 * wrong-shaped fields fall back one by one to `defaults`; a retired state is
 * migrated (Req 3.13) and an unknown one falls back to the default state.
 * @param {string} id
 * @param {{ state?: unknown, x: number, y: number, dock?: unknown, h?: unknown }} defaults
 * @param {UiStorage | null} [storage] - Defaults to the page's local storage.
 * @returns {PanelRecord}
 */
export function loadPanel(id, defaults, storage) {
  const state = migratePanelState(defaults.state);
  const dock = normalizeDock(defaults.dock);
  const { x, y } = defaults;
  /** @type {{ state: string, x: number, y: number, dock: string, h: number }} */
  const fallback = { state, x, y, dock, h: windowHeight(defaults.h) };
  const rec = uiGet(panelKey(id), fallback, storage);
  return {
    state: migratePanelState(rec.state, state),
    x: rec.x,
    y: rec.y,
    dock: rec.dock === 'left' || rec.dock === 'right' ? rec.dock : dock,
    h: windowHeight(rec.h),
  };
}

/**
 * Persist a panel's state, position, dock side, and window height (Req 3.6).
 * Never throws.
 * @param {string} id
 * @param {{ state: unknown, x: number, y: number, dock?: unknown, h?: unknown }} rec - Extra fields are ignored.
 * @param {UiStorage | null} [storage] - Defaults to the page's local storage.
 * @returns {boolean} True when the record was stored.
 */
export function savePanel(id, rec, storage) {
  const { x, y } = rec;
  const state = migratePanelState(rec.state);
  return uiSet(panelKey(id), { state, x, y, dock: normalizeDock(rec.dock), h: windowHeight(rec.h) }, storage);
}
