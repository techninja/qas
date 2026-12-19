/**
 * Sim_Worker core: the Photolysis_Record (subatomic-expansion task 15.8,
 * Req 56.1, 56.5; design Component 29, D28, OD33).
 *
 * `bonds::kick_pair`, the kernel's one photon-kick path, records every pair
 * a photolysis (ozone, knallgas_3d_ign, h2_cl2) or a photon-mode ignition
 * (the Spark of knallgas, knallgas_3d and h2_f2, an `inject` of mode 0)
 * kicks (`get_photolysis_hits`, `PHOTOLYSIS_STRIDE` numbers a hit). A kick
 * is chemistry, so the kernel keeps the record with the Subatomic_Layer on
 * or off, and `collectPhotolysis` runs after every step whatever the
 * layer: one `wasm_photolysis_len` call, and nothing more while it returns
 * 0, which it does on every frame but a firing one. The copy names the two
 * atoms by page id (`c.slotToId`, −1 when none); the kernel rows are
 * untouched. `radiationDelivery` hands the hits over with the next
 * Snapshot's Radiation_Delivery (`photolysisRecord`), up to
 * `MAX_SNAP_PHOTOLYSIS`; more are dropped and counted (`photolysisInfo`). A
 * load starts a new epoch and drops the record. Display data only: no
 * reply, no log entry. Merged into `simCoreParticleCmds.js`. Relative
 * imports only (worker scope).
 * @module sim/simCorePhotolysis
 */
import { MAX_SNAP_PHOTOLYSIS, PHOTOLYSIS_F, PHOTOLYSIS_STRIDE } from './simProtocolTracks.js';

/** `wasm_track_stats` indices of the kernel's photolysis counters (hits, overflow). */
const STATS_AT = 9;

/**
 * The core's photolysis hits for the current epoch, by page id, and the
 * hits dropped at the snapshot cap since the load.
 * @param {any} c
 * @returns {{ epoch: number, hits: number[], dropped: number }}
 */
export function photolysisRecord(c) {
  if (c.st.photolysis?.epoch !== c.st.epoch)
    c.st.photolysis = { epoch: c.st.epoch, hits: [], dropped: 0 };
  return c.st.photolysis;
}

/** After a step, the layer on or off: keep the frame's photolysis hits for the next snapshot. @param {any} c */
export function collectPhotolysis(c) {
  if (!(c.wasm.wasm_photolysis_len?.() > 0)) return;
  const t = photolysisRecord(c);
  const flat = c.wasm.get_photolysis_hits();
  const rows = flat.length / PHOTOLYSIS_STRIDE;
  const room = Math.max(0, Math.min(rows, MAX_SNAP_PHOTOLYSIS - t.hits.length / PHOTOLYSIS_STRIDE));
  for (let r = 0; r < room; r++) {
    const o = r * PHOTOLYSIS_STRIDE;
    for (let k = 0; k < PHOTOLYSIS_STRIDE; k++) {
      const slot = k === PHOTOLYSIS_F.I || k === PHOTOLYSIS_F.J;
      t.hits.push(slot ? (c.slotToId.get(flat[o + k]) ?? -1) : flat[o + k]);
    }
  }
  t.dropped += rows - room;
}

/** The reads of this module: not logged (`simCore.js` READS). */
export const PHOTOLYSIS_READS = ['photolysisHits', 'photolysisInfo'];

/** @type {Record<string, (c: any, cmd: any) => any>} */
export const PHOTOLYSIS_COMMANDS = {
  /**
   * Read: the last frame's photolysis hits as the kernel keeps them,
   * `PHOTOLYSIS_STRIDE` numbers each by kernel slot (the `qas_sim
   * --photolysis` PH lines); stamped `atFrame: k`, those of the step to
   * frame k. Empty for an older build.
   */
  photolysisHits: (c) => Array.from(c.wasm.get_photolysis_hits?.() ?? []),
  /**
   * Read: `{ hits, overflow, snapshotDropped }`, the kernel's hits recorded
   * and dropped since the load (`wasm_track_stats`) and the worker's drops
   * at the snapshot cap since the load.
   */
  photolysisInfo(c) {
    const s = Array.from(c.wasm.wasm_track_stats?.() ?? []);
    const [hits = 0, overflow = 0] = s.slice(STATS_AT, STATS_AT + 2);
    return { hits, overflow, snapshotDropped: photolysisRecord(c).dropped };
  },
};
