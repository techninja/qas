/**
 * UI persistence — a namespaced local-storage record per UI surface
 * (`ui.toolbar`, `ui.panel.<id>`, `ui.tool`, `ui.view`).
 *
 * Reads and writes never throw. Absent storage (no `localStorage`, a
 * SecurityError on access, private mode), a corrupt record (JSON parse error,
 * wrong shape), and a failed write (quota exceeded) all fall back to the
 * caller's defaults and `console.warn`, so the UI boots with its defaults.
 * @module utils/uiPersist
 */

/** Key prefix that isolates UI state from other local-storage records. */
export const UI_NS = 'ui.';

/**
 * Full storage key for a UI record name.
 * @param {string} name - Record name, e.g. `toolbar` or `panel.inspector`.
 * @returns {string}
 */
export const uiKey = (name) => UI_NS + name;

/**
 * @typedef {{ getItem(k: string): string | null, setItem(k: string, v: string): void }} UiStorage
 */

/**
 * @param {string} what
 * @param {unknown} [err]
 */
function warn(what, err) {
  console.warn(`[uiPersist] ${what}`, err instanceof Error ? err.message : (err ?? ''));
}

/**
 * The page's local storage, or `null` when absent or access throws.
 * @returns {UiStorage | null}
 */
export function defaultStorage() {
  try {
    const s = globalThis.localStorage;
    return s && typeof s.getItem === 'function' ? s : null;
  } catch (e) {
    warn('local storage unavailable:', e);
    return null;
  }
}

/** @param {unknown} v */
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * True when `v` has the same JSON kind as the default `d` (numbers finite).
 * @param {unknown} v
 * @param {unknown} d
 */
function sameKind(v, d) {
  if (d === null || v === null) return v === d;
  if (Array.isArray(d)) return Array.isArray(v);
  if (typeof d === 'number') return typeof v === 'number' && Number.isFinite(v);
  return typeof v === typeof d && !Array.isArray(v);
}

/**
 * Fit a parsed value to the defaults' shape. An object default keeps only its
 * own keys, taking each stored field of the same kind and the default
 * otherwise. Returns `undefined` when the value cannot fit.
 * @param {unknown} stored
 * @param {unknown} fallback
 */
function conform(stored, fallback) {
  if (fallback === undefined) return stored;
  if (!isRecord(fallback)) return sameKind(stored, fallback) ? stored : undefined;
  if (!isRecord(stored)) return undefined;
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, d] of Object.entries(fallback)) out[k] = sameKind(stored[k], d) ? stored[k] : d;
  return out;
}

/** @param {unknown} v */
const copy = (v) => (isRecord(v) ? { ...v } : v);

/**
 * Read a UI record, falling back to `fallback` when storage is absent, the
 * record is missing, or it is corrupt. Never throws.
 * @template T
 * @param {string} name - Record name inside the `ui.` namespace.
 * @param {T} fallback - Defaults; an object default also fixes the shape.
 * @param {UiStorage | null} [storage] - Defaults to the page's local storage.
 * @returns {T}
 */
export function uiGet(name, fallback, storage = defaultStorage()) {
  const key = uiKey(name);
  const defaults = () => /** @type {T} */ (copy(fallback));
  if (!storage) {
    warn(`read ${key} skipped: local storage unavailable, using defaults`);
    return defaults();
  }
  /** @type {string | null | undefined} */
  let raw;
  try {
    raw = storage.getItem(key);
    if (raw === null || raw === undefined) return defaults();
    const fit = conform(JSON.parse(raw), fallback);
    if (fit !== undefined) return /** @type {T} */ (fit);
    warn(`${key} has the wrong shape, using defaults`);
  } catch (e) {
    // `raw` is still unset when getItem threw; set when JSON.parse threw.
    warn(
      `${raw === null || raw === undefined ? `read ${key} failed` : `corrupt ${key}`}, using defaults:`,
      e,
    );
  }
  return defaults();
}

/**
 * Write a UI record as JSON. Never throws.
 * @param {string} name - Record name inside the `ui.` namespace.
 * @param {unknown} value - A JSON-serialisable value.
 * @param {UiStorage | null} [storage] - Defaults to the page's local storage.
 * @returns {boolean} True when the record was stored.
 */
export function uiSet(name, value, storage = defaultStorage()) {
  const key = uiKey(name);
  if (!storage) {
    warn(`write ${key} skipped: local storage unavailable`);
    return false;
  }
  /** @type {unknown} */
  let json;
  try {
    json = JSON.stringify(value); // `undefined` for undefined or a function
  } catch (e) {
    json = e; // cyclic or BigInt
  }
  if (typeof json !== 'string') {
    warn(`write ${key} skipped: value is not serialisable:`, json);
    return false;
  }
  try {
    storage.setItem(key, json);
    return true;
  } catch (e) {
    warn(`write ${key} failed (quota or private mode):`, e);
    return false;
  }
}
