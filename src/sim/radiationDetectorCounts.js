/**
 * The Detector_Plot's counts by source, for its counts-from choice
 * (subatomic-expansion task 15.6; Req 53.1–53.3; design Component 28, OD31).
 * Pure; radiationAnalysisDetector.js holds one set while mounted.
 *
 * - All hits: one Detector (radiationDetector.js) counts every hit at
 *   once and carries the epoch, t₀, why and the clock marks; the mount
 *   anchors, resets and marks only this one.
 * - Each source: one more Detector per source "z:n", made on the first hit
 *   decided under it (so its bins hold every such hit since the epoch's
 *   start or the mount). It follows the all-hits one's t₀, why, marks and
 *   "now", and keeps an R₀ mean of its own from its own bins, so switching
 *   the choice shows that source's rate, R₀ and curve at once.
 * - A hit is held until its source is decided (radiationDetectorFrom.js,
 *   the late-link rule); one decided as '' (no nuclide) counts only under
 *   every hit and in `other`.
 * - `wait`: the anchor waiting for the free neutrons after a stop
 *   (radiationDetectorWait.js), null when t₀ is set; Freeze copies it.
 * @module sim/radiationDetectorCounts
 */
import * as D from '#sim/radiationDetector.js';
import { settleHits } from '#sim/radiationDetectorFrom.js';

/** The choice of every hit. */
export const FROM_ALL = 'all';

/**
 * @typedef {{ all: D.Detector, by: Map<string, D.Detector>,
 *   held: import('#sim/radiationDetectorFrom.js').SourcedHit[], other: number,
 *   wait: import('#sim/radiationDetectorWait.js').NeutronWait | null }} Counts
 */

/** The counts over the all-hits Detector `all`. @param {D.Detector} all @returns {Counts} */
export const createCounts = (all) => ({ all, by: new Map(), held: [], other: 0, wait: null });

/** A new epoch (beside `resetDetector` of the all-hits one): no source, no held hit, no wait. @param {Counts} c */
export function clearCounts(c) {
  c.by.clear();
  [c.held.length, c.other, c.wait] = [0, 0, null];
}

/** `d` takes the all-hits Detector's t₀, why, marks and "now", then its own R₀ mean. */
function follow(/** @type {D.Detector} */ d, /** @type {D.Detector} */ all) {
  if (d.at !== all.at || d.why !== all.why) D.anchorAt(d, all.at, all.why);
  [d.marks, d.epoch] = [all.marks, all.epoch];
  D.advance(d, all.now);
  return d;
}

/**
 * The Detector of `key` (`FROM_ALL`, or a source "z:n"), made with no hits on first use: a
 * finished R₀ window then held none of them, so its mean is 0.
 * @param {Counts} c @param {string} key @returns {D.Detector}
 */
export function detectorOf(c, key) {
  if (key === FROM_ALL) return c.all;
  let d = c.by.get(key);
  if (!d) {
    d = D.anchorAt(D.createDetector(c.all.now, c.all.epoch), c.all.at, c.all.why);
    d.mean = 0;
    c.by.set(key, d);
  }
  return follow(d, c.all);
}

/**
 * Count the held hits whose source can be decided now under it. Every source then follows
 * the all-hits Detector, so each keeps its R₀ mean while the ring holds its window.
 * @param {Counts} c @param {any} [store] @returns {number} the hits counted under a source
 */
export function settleCounts(c, store) {
  let n = 0;
  for (const { frame, key } of settleHits(c.held, store)) {
    if (key) n += Number(D.addHit(detectorOf(c, key), frame));
    else c.other++;
  }
  for (const d of c.by.values()) follow(d, c.all);
  return n;
}

/**
 * Take one Geiger hit: counted under every hit now, and held for its source.
 * @param {Counts} c @param {import('#sim/radiationDetectorFrom.js').SourcedHit} hit @param {any} [store]
 */
export function takeHit(c, hit, store) {
  D.addHit(c.all, hit.frame);
  c.held.push(hit);
  return settleCounts(c, store);
}

/** A copy for Freeze: every Detector's bins, t₀ and marks, and the wait, as they are now. @param {Counts} c @returns {Counts} */
export function frozenCounts(c) {
  const copy = (/** @type {D.Detector} */ d) => ({ ...d, counts: d.counts.slice(), slot: d.slot.slice(), marks: [...d.marks] }); // prettier-ignore
  return { all: copy(c.all), by: new Map([...c.by].map(([k, d]) => [k, copy(d)])), held: [], other: c.other, wait: c.wait && { ...c.wait } }; // prettier-ignore
}
