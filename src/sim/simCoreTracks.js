/**
 * Sim_Worker core: the track vertices and Photon_Rays (subatomic-expansion
 * task 3.27, Req 34.1, 35.1) and the Range_Scale command.
 *
 * The kernel keeps one frame's vertices and rays (`get_track_verts`,
 * `get_photon_rays`); the worker may step several frames between two
 * snapshots, and an MeV track appears whole in the frame its particle is
 * born, so after every step `collectTracks` appends them to the core's
 * record, reading the two exports only when `wasm_track_len` is not 0 (one
 * call returning a number per step otherwise, as `wasm_atoms_born`). The
 * snapshot hands the record over and clears it (`takeTracks`, as the bond
 * events), keeping at most `MAX_SNAP_TRACK_VERTS` vertices and
 * `MAX_SNAP_PHOTON_RAYS` rays; more are dropped and counted (`trackInfo`). A
 * load starts a new epoch and drops the record. The record also holds the
 * Particle_Births and event rows of `simCoreEvents.js` (task 13.1). Merged
 * into `simCoreParticleCmds.js`. Relative imports only (worker scope).
 * @module sim/simCoreTracks
 */
import {
  MAX_SNAP_PHOTON_RAYS,
  MAX_SNAP_TRACK_VERTS,
  RAY_STRIDE,
  TRACK_STRIDE,
} from './simProtocolTracks.js';

/**
 * The core's record for the current epoch: the vertices and rays, the
 * births and the Decay, Capture and Interaction_Event rows (task 13.1), and
 * the records dropped at the snapshot caps since the load, in that order.
 * @param {any} c
 */
export function trackRecord(c) {
  if (c.st.tracks?.epoch !== c.st.epoch) {
    const [verts, rays, births, decays, captures, interacts] = [[], [], [], [], [], []];
    const dropped = [0, 0, 0, 0, 0, 0];
    c.st.tracks = { epoch: c.st.epoch, verts, rays, births, decays, captures, interacts, dropped };
  }
  return c.st.tracks;
}
const record = trackRecord;

/** Append `flat` to `list` up to `cap` numbers; count the records dropped in `dropped[k]`. */
function append(t, list, flat, cap, stride, k) {
  const room = Math.max(0, Math.min(flat.length, cap - list.length));
  for (let i = 0; i < room; i++) list.push(flat[i]);
  t.dropped[k] += (flat.length - room) / stride;
}

/** After a step: keep the frame's vertices and rays for the next snapshot. @param {any} c */
export function collectTracks(c) {
  if (!(c.wasm.wasm_track_len?.() > 0)) return;
  const t = record(c);
  append(
    t,
    t.verts,
    c.wasm.get_track_verts(),
    MAX_SNAP_TRACK_VERTS * TRACK_STRIDE,
    TRACK_STRIDE,
    0,
  );
  append(t, t.rays, c.wasm.get_photon_rays(), MAX_SNAP_PHOTON_RAYS * RAY_STRIDE, RAY_STRIDE, 1);
}

/** For a snapshot: the vertices and rays since the previous one, handed over. @param {any} c */
export function takeTracks(c) {
  const t = record(c);
  const out = { verts: t.verts, rays: t.rays };
  [t.verts, t.rays] = [[], []];
  return out;
}

/**
 * @typedef {{ epoch: number, frame: number, n: number, trackVerts: Float64Array,
 *   nTrackVerts: number, photonRays: Float64Array, nPhotonRays: number }} TrackDelivery
 */
/**
 * The Track_Delivery of a snapshot whose taken record `t` (`takeTracks`,
 * with its counts `nv` and `nr`) holds vertices or rays (task 3.28): the
 * same two blocks as the snapshot, as typed arrays the publisher posts on
 * the ordered message channel (`simWorkerPublish.js`), so the page reads
 * every snapshot's vertices even when its newest-snapshot read skips one.
 * Null, allocating nothing, when both are empty. `n` numbers the epoch's
 * deliveries from 0, so the page can tell a lost one. Display data only:
 * no reply, no log, no kernel call, and the snapshot blocks are unchanged.
 * `more` counts the other records of a Radiation_Delivery (task 13.1), which
 * is built even when both blocks are empty.
 * @param {any} c @param {{ verts: number[], rays: number[], nv: number, nr: number }} t
 * @param {number} [more]
 * @returns {TrackDelivery | null}
 */
export function trackDelivery(c, t, more = 0) {
  if (t.nv + t.nr + more === 0) return null;
  const st = c.st;
  if (st.trackDeliveries?.epoch !== st.epoch) st.trackDeliveries = { epoch: st.epoch, n: 0 };
  return {
    epoch: st.epoch,
    frame: st.frame,
    n: st.trackDeliveries.n++,
    trackVerts: Float64Array.from(t.verts),
    nTrackVerts: t.nv,
    photonRays: Float64Array.from(t.rays),
    nPhotonRays: t.nr,
  };
}

/** The reads of this module: not logged (`simCore.js` READS). */
export const TRACK_READS = ['trackVerts', 'photonRays', 'particleBirths', 'trackInfo'];

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const TRACK_COMMANDS = {
  /**
   * Set the Range_Scale `scale` (finite, ≥ 0; 0 turns the charged
   * particles' slowing and scattering off), as the CLI `--range-scale` and
   * the Commands_File `rangeScale` entry do. It lasts until the next load or
   * reset, which set it back to the default 7.25·10⁷. Returns `{ ok, scale }`:
   * ok false, nothing changed, for a negative or non-finite scale.
   */
  rangeScale(c, cmd) {
    const ok = c.wasm.wasm_set_range_scale(Number(cmd.scale));
    return { ok, scale: c.wasm.wasm_get_range_scale() };
  },
  /**
   * Read: the last frame's track vertices, `TRACK_STRIDE` numbers each (the
   * `qas_sim --tracks` TV lines); stamped `atFrame: k`, those of the step to
   * frame k. Empty while the layer is off or for an older build.
   */
  trackVerts: (c) => Array.from(c.wasm.get_track_verts?.() ?? []),
  /** Read: the last frame's Photon_Rays, `RAY_STRIDE` numbers each (the PR lines). */
  photonRays: (c) => Array.from(c.wasm.get_photon_rays?.() ?? []),
  /** Read (task 13.1): the last frame's Particle_Births, `BIRTH_STRIDE` numbers each (the PB lines). */
  particleBirths: (c) => Array.from(c.wasm.get_particle_births?.() ?? []),
  /**
   * Read: `{ rangeScale, verts, rays, vertOverflow, rayOverflow,
   * thermalised, annihilated, births, birthOverflow, snapshotDropped }`, the
   * kernel's counters since the load (`wasm_track_stats`) and the worker's
   * drops at the snapshot caps since the load: `[verts, rays, births,
   * decays, captures, interactions]` (the last four task 13.1's).
   */
  trackInfo(c) {
    const s = Array.from(c.wasm.wasm_track_stats?.() ?? []);
    const names = [
      ...['rangeScale', 'verts', 'rays', 'vertOverflow', 'rayOverflow'],
      ...['thermalised', 'annihilated', 'births', 'birthOverflow'],
    ];
    return {
      ...Object.fromEntries(names.map((k, i) => [k, s[i] ?? 0])),
      snapshotDropped: [...record(c).dropped],
    };
  },
};
