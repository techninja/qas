/**
 * The Radiation_Analysis store's event part (subatomic-expansion task 13.17;
 * design Component 26 "Page store"; Req 45.6, 47.3, 47.7 read it later).
 * Pure, over a store made by `radiationStore.js`.
 *
 * - Event: one Decay, Capture or Interaction_Event row of a
 *   Radiation_Delivery, copied, with its type, its frame and its Parent_Key.
 * - `links`: particle id → the event that emitted it, from a Decay_Event's
 *   `first_particle` + `n_particles`, a Capture_Event's `first_photon` +
 *   `n_gamma`, and an Interaction_Event's `secondary`; `LINK_CAP` ids, the
 *   oldest evicted. A birth with none of these is "a source or a beam" (or,
 *   for a 511 keV photon, an annihilation).
 * - Parent_Table (`parents`): one entry per kind of parent, the key a
 *   decay's parent nuclide, mode and fed level, a capture's projectile and
 *   target, or an interaction's type and particle, with its first row, its
 *   flags OR'd (`DF_ILLUSTRATIVE` among them) and its count. The birth ring
 *   holds the entry's index as a birth's parent, so a histogram line can be
 *   labelled by its source long after the event left `links`.
 * - Event list: the `EVENT_CAP` newest births, decays and captures (the
 *   Interaction_Events only link), oldest first; `eventList` reads it
 *   newest first.
 * @module sim/radiationLinks
 */
import { DECAY_COLUMNS, DECAY_STRIDE } from '#sim/simCoreDecayCmds.js';
import { CAPTURE_COLUMNS, CAPTURE_STRIDE } from '#sim/simCoreCaptureCmds.js';
import { INTERACT_COLUMNS, INTERACT_STRIDE } from '#sim/simCoreParticleCmds.js';

/** Particle ids `links` keeps, events the list keeps, kinds of parent the table keeps. */
export const LINK_CAP = 8192;
export const EVENT_CAP = 50;
export const PARENT_CAP = 1024;

/** Column indices by name. @param {readonly string[]} cols @param {string[]} names */
const at = (cols, names) => Object.fromEntries(names.map((k) => [k, cols.indexOf(k)]));
const D = at(DECAY_COLUMNS, ['frame', 'parent', 'mode', 'level_kev', 'flags', 'n_particles', 'first_particle']); // prettier-ignore
const C = at(CAPTURE_COLUMNS, ['frame', 'kind', 'z0', 'n0', 'n_gamma', 'first_photon', 'flags']);
const I = at(INTERACT_COLUMNS, ['frame', 'type', 'kind', 'secondary', 'flags']);

/**
 * The three event logs: the delivery fields, the stride, the columns read,
 * the Parent_Key and the emitted ids `[first, count]`.
 */
export const EVENT_TYPES = Object.freeze([
  { type: 'decay', rows: 'decayEvents', n: 'nDecay', stride: DECAY_STRIDE, col: D, listed: true,
    key: (r) => `d:${r[D.parent]}:${r[D.mode]}:${r[D.level_kev]}`,
    emits: (r) => [r[D.first_particle], r[D.n_particles]] }, // prettier-ignore
  { type: 'capture', rows: 'captureEvents', n: 'nCapture', stride: CAPTURE_STRIDE, col: C, listed: true,
    key: (r) => `c:${r[C.kind]}:${r[C.z0]}:${r[C.n0]}`,
    emits: (r) => [r[C.first_photon], r[C.n_gamma]] }, // prettier-ignore
  { type: 'interaction', rows: 'interactEvents', n: 'nInteract', stride: INTERACT_STRIDE, col: I, listed: false,
    key: (r) => `i:${r[I.type]}:${r[I.kind]}`,
    emits: (r) => [r[I.secondary], r[I.secondary] >= 0 ? 1 : 0] }, // prettier-ignore
]);

/**
 * @typedef {{ type: string, frame: number, row: Float64Array, parent: number }} RadiationEvent
 * @typedef {{ index: number, key: string, type: string, row: Float64Array, flags: number,
 *   count: number }} ParentEntry
 * @typedef {{ type: 'birth', frame: number, id: number, kind: number, keV: number,
 *   event: RadiationEvent | null }} BirthEntry
 * @typedef {{ links: Map<number, RadiationEvent>, parents: ParentEntry[],
 *   parentKeys: Map<string, number>, events: (RadiationEvent | BirthEntry)[] }} LinkState
 */

/** Fresh link state. @returns {LinkState} */
export const createLinks = () => ({ links: new Map(), parents: [], parentKeys: new Map(), events: [] }); // prettier-ignore

/** Forget everything. @param {LinkState} s */
export function clearLinks(s) {
  s.links.clear();
  s.parentKeys.clear();
  [s.parents.length, s.events.length] = [0, 0];
}

/** Append `e` to the event list, keeping the newest EVENT_CAP. @param {LinkState} s */
export function listEvent(s, /** @type {RadiationEvent | BirthEntry} */ e) {
  s.events.push(e);
  if (s.events.length > EVENT_CAP) s.events.splice(0, s.events.length - EVENT_CAP);
}

/** The Parent_Table index of `row` (added on first sight), −1 past PARENT_CAP. */
function parentOf(/** @type {LinkState} */ s, t, /** @type {Float64Array} */ row) {
  const key = t.key(row);
  let k = s.parentKeys.get(key);
  if (k === undefined) {
    if (s.parents.length >= PARENT_CAP) return -1;
    k = s.parents.length;
    s.parents.push({ index: k, key, type: t.type, row, flags: 0, count: 0 });
    s.parentKeys.set(key, k);
  }
  const p = s.parents[k];
  p.flags |= row[t.col.flags];
  p.count++;
  return k;
}

/** Link the particle ids `[first, first + count)` to `ev`, evicting the oldest past LINK_CAP. */
function link(/** @type {LinkState} */ s, first, count, /** @type {RadiationEvent} */ ev) {
  for (let i = 0; i < count; i++) {
    s.links.delete(first + i); // a re-link moves to the newest end
    s.links.set(first + i, ev);
  }
  while (s.links.size > LINK_CAP) s.links.delete(/** @type {number} */ (s.links.keys().next().value)); // prettier-ignore
}

/**
 * Take a delivery's event rows: link their emitted ids, enter their parents
 * and list the decays and captures. Returns the events taken.
 * @param {LinkState} s @param {any} d  a Radiation_Delivery
 */
export function linkEvents(s, d) {
  let taken = 0;
  for (const t of EVENT_TYPES) {
    const rows = d[t.rows];
    for (let r = 0; rows && r < (d[t.n] ?? 0); r++) {
      const row = rows.slice(r * t.stride, (r + 1) * t.stride);
      /** @type {RadiationEvent} */
      const ev = { type: t.type, frame: row[t.col.frame], row, parent: parentOf(s, t, row) };
      const [first, count] = t.emits(row);
      if (first >= 0) link(s, first, count, ev);
      if (t.listed) listEvent(s, ev);
      taken++;
    }
  }
  return taken;
}

/** The event list, newest first. @param {LinkState} s */
export const eventList = (s) => s.events.slice().reverse();
