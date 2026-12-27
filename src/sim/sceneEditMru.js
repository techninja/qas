/**
 * The Element_Palette's most-recent-first order (canvas-first-ui task 30.1;
 * Req 37.2; design §30; Property 45). `pushRecent` and `paletteOrder` are
 * pure; `loadRecent` and `saveRecent` read and write the `ui.palette` record
 * `{ recent }` through uiPersist on an injected storage (default: local
 * storage), so a corrupt or missing record falls back to no recent element.
 *
 * - `pushRecent(list, sym)`: `sym` at the front, each symbol once, at most
 *   RECENT_MAX long, so placing the element already at the front leaves the
 *   list unchanged. The page calls it on every placement (Req 37.2 counts
 *   placed elements, not elements chosen and never placed).
 * - `paletteOrder(recent, all)`: the recent symbols that are in `all`, in
 *   recency order and once each, then the rest of `all` in its own order
 *   (the Element_Table, `EL_SYMBOLS`, which is periodic-table order).
 * RECENT_MAX is 4: the palette's first row on a phone, so the recent picks
 * sit together and the rest of the table keeps a stable order below them.
 * @module sim/sceneEditMru
 */
import { uiGet, uiSet } from '#utils/uiPersist.js';

/** How many recently placed elements lead the palette. */
export const RECENT_MAX = 4;
/** uiPersist record name of the palette (`ui.palette`). */
export const PALETTE_KEY = 'palette';

/**
 * The recent list after placing `sym`: `sym` first, then the others in
 * their order, each once, capped at `max` (at least 1).
 * @param {readonly string[]} list @param {string} sym @param {number} [max]
 * @returns {string[]}
 */
export function pushRecent(list, sym, max = RECENT_MAX) {
  return [...new Set([sym, ...list])].slice(0, Math.max(1, max));
}

/**
 * The palette order: the recent symbols found in `all` (deduped, recency
 * order), then every other symbol of `all` in its order. Each symbol of
 * `all` appears exactly once.
 * @param {readonly string[]} recent @param {readonly string[]} all
 * @returns {string[]}
 */
export function paletteOrder(recent, all) {
  const known = new Set(all);
  const head = [...new Set(recent)].filter((s) => known.has(s));
  const lead = new Set(head);
  return [...head, ...all.filter((s) => !lead.has(s))];
}

/**
 * The persisted recent list: only symbols of `all`, once each, at most RECENT_MAX.
 * @param {readonly string[]} all
 * @param {import('#utils/uiPersist.js').UiStorage | null} [storage]
 * @returns {string[]}
 */
export function loadRecent(all, storage) {
  const { recent } = uiGet(PALETTE_KEY, { recent: /** @type {unknown[]} */ ([]) }, storage);
  const known = new Set(all);
  const ok = recent.filter((s) => typeof s === 'string' && known.has(s));
  return [...new Set(/** @type {string[]} */ (ok))].slice(0, RECENT_MAX);
}

/**
 * Persist the recent list as `ui.palette`.
 * @param {readonly string[]} recent
 * @param {import('#utils/uiPersist.js').UiStorage | null} [storage]
 * @returns {boolean} true when stored
 */
export const saveRecent = (recent, storage) => uiSet(PALETTE_KEY, { recent: [...recent] }, storage);
