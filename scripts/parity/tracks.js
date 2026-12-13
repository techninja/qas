/**
 * Track vertex and Photon_Ray parity (subatomic-expansion task 3.27, Req
 * 34.1, 35.1, 6.5): every frame's vertices and rays of a layer-on run, bit
 * for bit across the CLI (`qas_sim --tracks` TV and PR lines), the raw
 * Wasm_Build (`get_track_verts` and `get_photon_rays` after each step) and
 * the Sim_Worker (`trackVerts` and `photonRays` reads stamped at each frame).
 *
 * A vertex row is `[frame, id, x, y, z, ke_kev, flags]` and a ray row
 * `[frame, x0, y0, z0, x1, y1, z1, e_ev, flags]`: the frame counter after
 * the step, then the kernel record. The lines print the reals in the
 * shortest form that reads back to the same f64.
 * @module scripts/parity/tracks
 */
import { RAY_STRIDE, TRACK_STRIDE } from '../../src/sim/simProtocolTracks.js';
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
