/**
 * The per-frame reads of a raw Wasm_Build parity run with the Subatomic_Layer
 * on (split from `composition.js`, subatomic-expansion task 3.27): after
 * each step, the Composition_Events, the Energy-ledger row (task 3.1), the
 * Decay_Events (3.2), the particle buffer (3.5), the Interaction_ (3.9) and
 * Capture_Events (3.23), the track vertices and Photon_Rays (3.27), the
 * Particle_Births (13.1) and the photolysis hits (15.8, the layer on or
 * off), as the CLI prints its CE, LG, DE, P, IX, NC, TV, PR, PB and PH lines.
 * @module scripts/parity/wasmFrame
 */
import { chunkRows } from './rows.js';
import { decayRows } from './decay.js';
import { particleRows } from './particles.js';
import { interactRows } from './interact.js';
import { captureRows } from './capture.js';
import { birthRows, photolysisRows, rayRows, trackRows } from './tracks.js';

/** Composition_Event row length (`composition_api::COMP_EVENT_STRIDE`). */
const EVENT_STRIDE = 10;

/** Empty rows of every per-frame part. */
export const frameRows = () => ({
  events: [],
  ledger: [],
  decays: [],
  particles: [],
  interacts: [],
  captures: [],
  tracks: [],
  rays: [],
  births: [],
  photolysis: [],
});

/**
 * Append the reads after the step to `frame` to `r` (`frameRows`); the
 * ledger row is `[frame, ...wasm_ledger]`. An older build without an export
 * gives no rows of that part.
 * @param {any} w @param {number} frame @param {Record<string, any[]>} r
 */
export function readFrame(w, frame, r) {
  r.events.push(...chunkRows(w.wasm_comp_events(), EVENT_STRIDE));
  if (w.wasm_ledger().length) r.ledger.push([frame, ...w.wasm_ledger()]);
  r.decays.push(...decayRows(w.wasm_decay_log()));
  r.particles.push(...particleRows(frame, w.get_particles()));
  r.interacts.push(...interactRows(w.wasm_interact_log?.()));
  r.captures.push(...captureRows(w.wasm_capture_log?.()));
  r.tracks.push(...trackRows(frame, w.get_track_verts?.()));
  r.rays.push(...rayRows(frame, w.get_photon_rays?.()));
  r.births.push(...birthRows(frame, w.get_particle_births?.()));
  r.photolysis.push(...photolysisRows(frame, w.get_photolysis_hits?.()));
}
