/**
 * Sim_Worker core: the Radiation_Delivery's Particle_Births and event rows
 * (subatomic-expansion task 13.1, Req 44.3, 44.4; design Component 26, D24).
 *
 * The kernel keeps one frame's Particle_Births (`get_particle_births`) and
 * Decay, Capture and Interaction_Event logs (`wasm_decay_log`,
 * `wasm_capture_log`, `wasm_interact_log`). After every step, beside
 * `collectTracks`, `collectRadiation` appends them to the core's track
 * record (`trackRecord`), reading the births only when `wasm_birth_len` is
 * not 0 and nothing at all while the layer is off (one `wasm_get_subatomic`
 * call per step; design R12). Each event row's slot column becomes the
 * page id (`c.slotToId`, −1 when none) in the record's copy; the kernel
 * rows are untouched. A Snapshot takes them (`radiationDelivery`) up to
 * `MAX_SNAP_BIRTHS` births and `MAX_SNAP_EVENT_ROWS` rows of each log; more
 * are dropped and counted (`trackInfo.snapshotDropped`). The photolysis
 * hits (`simCorePhotolysis.js`, task 15.8), collected whatever the layer,
 * ride the same delivery as its `photolysis` block. Display data only: no
 * reply, no log entry, no kernel call. Relative imports only (worker scope).
 * @module sim/simCoreEvents
 */
import { BIRTH_STRIDE, MAX_SNAP_BIRTHS, MAX_SNAP_EVENT_ROWS } from './simProtocolTracks.js';
import { PHOTOLYSIS_STRIDE } from './simProtocolTracks.js';
import { trackDelivery, trackRecord } from './simCoreTracks.js';
import { photolysisRecord } from './simCorePhotolysis.js';
import { DECAY_COLUMNS, DECAY_STRIDE } from './simCoreDecayCmds.js';
import { CAPTURE_COLUMNS, CAPTURE_STRIDE } from './simCoreCaptureCmds.js';
import { INTERACT_COLUMNS, INTERACT_STRIDE } from './simCoreParticleCmds.js';

/**
 * The three event logs: the record list, the export, the stride, the slot
 * column and the index of the drop counter (after verts, rays and births).
 */
export const EVENT_LOGS = Object.freeze([
  { key: 'decays', read: 'wasm_decay_log', stride: DECAY_STRIDE, slot: DECAY_COLUMNS.indexOf('slot'), k: 3 }, // prettier-ignore
  { key: 'captures', read: 'wasm_capture_log', stride: CAPTURE_STRIDE, slot: CAPTURE_COLUMNS.indexOf('slot'), k: 4 }, // prettier-ignore
  { key: 'interacts', read: 'wasm_interact_log', stride: INTERACT_STRIDE, slot: INTERACT_COLUMNS.indexOf('slot'), k: 5 }, // prettier-ignore
]);

/** Append the rows of `flat` (`stride` each) to `list` up to `cap` rows, translating column `slot`. */
function appendRows(t, list, flat, log, cap, slotToId) {
  const rows = flat.length / log.stride;
  const room = Math.max(0, Math.min(rows, cap - list.length / log.stride));
  for (let r = 0; r < room; r++) {
    const o = r * log.stride;
    for (let i = 0; i < log.stride; i++)
      list.push(i === log.slot ? (slotToId.get(flat[o + i]) ?? -1) : flat[o + i]);
  }
  t.dropped[log.k] += rows - room;
}

/** After a step: keep the frame's births and event rows for the next snapshot. @param {any} c */
export function collectRadiation(c) {
  const w = c.wasm;
  if (!w.wasm_get_subatomic?.()) return;
  const t = trackRecord(c);
  if (w.wasm_birth_len?.() > 0) {
    const b = w.get_particle_births();
    const room = Math.max(0, Math.min(b.length, MAX_SNAP_BIRTHS * BIRTH_STRIDE - t.births.length));
    for (let i = 0; i < room; i++) t.births.push(b[i]);
    t.dropped[2] += (b.length - room) / BIRTH_STRIDE;
  }
  for (const log of EVENT_LOGS) {
    const flat = w[log.read]?.();
    if (flat?.length) appendRows(t, t[log.key], flat, log, MAX_SNAP_EVENT_ROWS, c.slotToId);
  }
}

/**
 * @typedef {import('./simCoreTracks.js').TrackDelivery & {
 *   births: Float64Array, nBirths: number, decayEvents: Float64Array, nDecay: number,
 *   captureEvents: Float64Array, nCapture: number, interactEvents: Float64Array,
 *   nInteract: number, photolysis: Float64Array, nPhotolysis: number }} RadiationDelivery
 */
/**
 * The Radiation_Delivery of a snapshot: its Track_Delivery (`t`, the taken
 * vertices and rays) with the births and event rows since the previous
 * snapshot and (task 15.8) the photolysis hits by page id
 * (`simCorePhotolysis.js`, collected with the layer on or off), handed
 * over. Null, allocating nothing, when every count is 0; built when any is
 * above 0, so an electron capture that emits only a neutrino still arrives
 * with its Decay_Event, and a layer-off photolysis arrives with its hits.
 * @param {any} c @param {{ verts: number[], rays: number[], nv: number, nr: number }} t
 * @returns {RadiationDelivery | null}
 */
export function radiationDelivery(c, t) {
  const [r, p] = [trackRecord(c), photolysisRecord(c)];
  const [births, decays, captures, interacts] = [r.births, r.decays, r.captures, r.interacts];
  const hits = p.hits;
  const [nBirths, nPhotolysis] = [births.length / BIRTH_STRIDE, hits.length / PHOTOLYSIS_STRIDE];
  const [nDecay, nCapture, nInteract] = EVENT_LOGS.map((l) => r[l.key].length / l.stride);
  const d = trackDelivery(c, t, nBirths + nDecay + nCapture + nInteract + nPhotolysis);
  if (!d) return null;
  [r.births, r.decays, r.captures, r.interacts, p.hits] = [[], [], [], [], []];
  return Object.assign(d, {
    births: Float64Array.from(births),
    nBirths,
    decayEvents: Float64Array.from(decays),
    nDecay,
    captureEvents: Float64Array.from(captures),
    nCapture,
    interactEvents: Float64Array.from(interacts),
    nInteract,
    photolysis: Float64Array.from(hits),
    nPhotolysis,
  });
}

/** The typed arrays of a delivery, the publisher's transfer list. @param {RadiationDelivery} d */
export const deliveryBuffers = (d) =>
  [
    d.trackVerts,
    d.photonRays,
    d.births,
    d.decayEvents,
    d.captureEvents,
    d.interactEvents,
    d.photolysis,
  ]
    .filter(Boolean)
    .map((a) => a.buffer);
