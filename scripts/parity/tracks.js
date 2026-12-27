/**
 * Track vertex and Photon_Ray parity (subatomic-expansion task 3.27, Req
 * 34.1, 35.1, 6.5): every frame's vertices and rays of a layer-on run, bit
 * for bit across the CLI (`qas_sim --tracks` TV and PR lines), the raw
 * Wasm_Build (`get_track_verts` and `get_photon_rays` after each step) and
 * the Sim_Worker (`trackVerts` and `photonRays` reads stamped at each frame).
 * Task 13.1 adds the Particle_Births (`--births` PB lines,
 * `get_particle_births`, the worker's `particleBirths` reads; Req 44.5),
 * task 15.8 the Photolysis_Record (`--photolysis` PH lines,
 * `get_photolysis_hits`, the worker's `photolysisHits` reads; Req 56.1),
 * kept with the layer on or off.
 *
 * A vertex row is `[frame, id, x, y, z, ke_kev, flags]`, a ray row
 * `[frame, x0, y0, z0, x1, y1, z1, e_ev, flags]`, a birth row `[frame,
 * id, kind, ke_kev, x, y, z]` and a photolysis row `[frame, i, j, e_kj,
 * source, fired]`: the frame counter after the step, then the kernel
 * record. The lines print the reals in the shortest form that reads back to
 * the same f64, a birth's kind and a hit's source by name.
 * @module scripts/parity/tracks
 */
import { BIRTH_STRIDE, RAY_STRIDE, TRACK_STRIDE } from '../../src/sim/simProtocolTracks.js';
import { PHOTOLYSIS_SOURCES, PHOTOLYSIS_STRIDE } from '../../src/sim/simProtocolTracks.js';
import { PARTICLE_KINDS } from '../../src/sim/simProtocolLayout.js';
import { chunkRows, sameRows } from './rows.js';

/** Vertex rows of one read at `frame`. @param {number} frame @param {ArrayLike<number>} flat */
export const trackRows = (frame, flat) =>
  chunkRows(flat ?? [], TRACK_STRIDE).map((r) => [frame, ...r]);
/** Ray rows of one read at `frame`. @param {number} frame @param {ArrayLike<number>} flat */
export const rayRows = (frame, flat) => chunkRows(flat ?? [], RAY_STRIDE).map((r) => [frame, ...r]);
/** The rows of the lines starting `prefix`, in print order. @param {string} err @param {string} prefix */
const lines = (err, prefix) =>
  err
    .split('\n')
    .filter((l) => l.startsWith(prefix))
    .map((l) => l.split('\t').slice(1).map(Number));
/** The `TV` rows. @param {string} err */
export const cliTracks = (err) => lines(err, 'TV\t');
/** The `PR` rows. @param {string} err */
export const cliRays = (err) => lines(err, 'PR\t');

/** The first difference between `rows` and the CLI's, named `what`, or null. */
function mismatch(what, rows, cli) {
  if (sameRows(rows, cli)) return null;
  const k = rows.findIndex((r, i) => !sameRows([r], cli[i] ? [cli[i]] : []));
  const i = k < 0 ? Math.min(rows.length, cli.length) : k;
  return `${what} row ${i} (${rows.length} vs ${cli.length} rows): ${rows[i]?.join(' ')} ≠ CLI ${cli[i]?.join(' ')}`;
}
/** A leg's vertex rows against the TV lines. @param {number[][]} rows @param {string} cliErr */
export const trackMismatch = (rows, cliErr) => mismatch('track vertex', rows, cliTracks(cliErr));
/** A leg's ray rows against the PR lines. @param {number[][]} rows @param {string} cliErr */
export const rayMismatch = (rows, cliErr) => mismatch('Photon_Ray', rows, cliRays(cliErr));

/** Birth rows of one read at `frame` (task 13.1). @param {number} frame @param {ArrayLike<number>} flat */
export const birthRows = (frame, flat) =>
  chunkRows(flat ?? [], BIRTH_STRIDE).map((r) => [frame, ...r]);
/** The `PB` rows, the kind by its code. @param {string} err */
export const cliBirths = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('PB\t'))
    .map((l) => l.split('\t').slice(1))
    .map((c) => [
      Number(c[0]),
      Number(c[1]),
      PARTICLE_KINDS.indexOf(c[2]),
      ...c.slice(3).map(Number),
    ]);
/** A leg's birth rows against the PB lines. @param {number[][]} rows @param {string} cliErr */
export const birthMismatch = (rows, cliErr) => mismatch('Particle_Birth', rows, cliBirths(cliErr));

/** Photolysis rows of one read at `frame` (task 15.8). @param {number} frame @param {ArrayLike<number>} flat */
export const photolysisRows = (frame, flat) =>
  chunkRows(flat ?? [], PHOTOLYSIS_STRIDE).map((r) => [frame, ...r]);
/** The `PH` rows, the source by its code. @param {string} err */
export const cliPhotolysis = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('PH\t'))
    .map((l) => l.split('\t').slice(1))
    .map((c) => [...c.slice(0, 4).map(Number), PHOTOLYSIS_SOURCES.indexOf(c[4]), Number(c[5])]);
/** A leg's photolysis rows against the PH lines. @param {number[][]} rows @param {string} cliErr */
export const photolysisMismatch = (rows, cliErr) =>
  mismatch('photolysis hit', rows, cliPhotolysis(cliErr));
