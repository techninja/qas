/**
 * The Nuclide_Page_Data on the page (subatomic-expansion task 11.6, Req
 * 26.7, 26.8; design Component 14): the Full_Tier rows the Inspector needs
 * for a nuclide with no `src/data/nuclides.js` row, such as ¹²⁸I or ¹²⁸Xe.
 *
 * `loadFullTier` fetches `src/data/nuclidesFull.json` (served as
 * `/data/nuclidesFull.json`) once per page load, the first time it is
 * called, and parses it into a Map keyed `z-n-iso`. Later calls get the same
 * in-flight promise, then the Map. A failed fetch is not retried for the
 * composition that asked for it, only when a different one asks, so a
 * re-render cannot loop. The worker never loads it (the kernel has the
 * blob), and node tests install the file from disk with `setFullTier`.
 * @module sim/nuclideFull
 */

/** URL of the Nuclide_Page_Data, next to this module's `sim/` directory. */
export const FULL_TIER_URL = new URL('../data/nuclidesFull.json', import.meta.url).href;

/** @typedef {{ z: number, n: number, iso: number, flags: number, halfLife: string | null, modes: string[] }} FullEntry */
/** @typedef {'idle' | 'loading' | 'ready' | 'failed'} FullTierStatus */

/** The Full_Tier row bits of the page data (`flags` in its header; `fullLayout.js::FLAG`). */
export const FULL_FLAG = Object.freeze({
  STABLE: 1,
  UNBOUND: 2,
  MASS_ESTIMATED: 4,
  HL_ESTIMATED: 8,
  HL_LIMIT: 16,
  HL_NONE: 32,
  DETAILED: 64,
  /** A half-life but no decay mode the Decay_Engine models (page data only; task 13.7). */
  NO_CHANNEL: 128,
});

/** @type {Map<string, FullEntry> | null} */
let byKey = null;
/** @type {Promise<Map<string, FullEntry> | null> | null} */
let inFlight = null;
/** @type {FullTierStatus} */
let status = 'idle';
/** The composition key whose request failed: it does not retry. */
let failedFor = '';

/** Map key of the state `iso` (0 = ground) of (z, n). */
export const fullKey = (/** @type {number} */ z, /** @type {number} */ n, iso = 0) =>
  `${z}-${n}-${iso}`;

/**
 * Index a parsed Nuclide_Page_Data document by `z-n-iso`.
 * @param {{ cols: string[], rows: any[][] }} doc
 * @returns {Map<string, FullEntry>}
 */
export function indexFullTier(doc) {
  const want = ['z', 'n', 'iso', 'flags', 'halfLife', 'modes'];
  if (doc?.cols?.join() !== want.join()) throw new Error('nuclidesFull.json: unexpected columns');
  const out = new Map();
  for (const [z, n, iso, flags, halfLife, modes] of doc.rows)
    out.set(fullKey(z, n, iso), { z, n, iso, flags, halfLife, modes });
  return out;
}

/** Use `doc` as the loaded page data (node tests read the file from disk). @param {any} doc */
export function setFullTier(doc) {
  byKey = indexFullTier(doc);
  status = 'ready';
}

/** Forget the loaded data and any failure, as a new page load would (tests). */
export function forgetFullTier() {
  [byKey, inFlight, status, failedFor] = [null, null, 'idle', ''];
}

/** Where the page data stands. @returns {FullTierStatus} */
export const fullTierStatus = () => status;

/**
 * Load the page data once (memoised). `forKey` names the composition that
 * asks: after a failure, the same key gets null without a new fetch, and a
 * different key fetches again.
 * @param {string} [forKey]
 * @returns {Promise<Map<string, FullEntry> | null>} the Map, or null after a failure
 */
export function loadFullTier(forKey = '') {
  if (byKey) return Promise.resolve(byKey);
  if (inFlight) return inFlight;
  if (status === 'failed' && forKey === failedFor) return Promise.resolve(null);
  status = 'loading';
  /** @type {Promise<Response>} */
  let request;
  try {
    request = globalThis.fetch(FULL_TIER_URL); // the request starts now
  } catch (e) {
    request = Promise.reject(e); // no fetch here
  }
  const p = request
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(
      (doc) => (setFullTier(doc), byKey),
      () => ((status = 'failed'), (failedFor = forKey), null),
    );
  inFlight = p;
  void p.then(() => (inFlight = null));
  return p;
}

/**
 * The Full_Tier row of (z, n, iso): `undefined` until the data is loaded,
 * then the row or null. An isomer with no row of its own index (the
 * Snapshot says only "an isomer", task 1.11) takes the lowest isomer of (z, n).
 * @param {number} z @param {number} n @param {number} [iso]
 * @returns {FullEntry | null | undefined}
 */
export function fullTierEntry(z, n, iso = 0) {
  if (!byKey) return undefined;
  const exact = byKey.get(fullKey(z, n, iso));
  if (exact || iso === 0) return exact ?? null;
  for (let i = 1; i <= 6; i++)
    if (byKey.has(fullKey(z, n, i))) return byKey.get(fullKey(z, n, i)) ?? null;
  return null;
}
