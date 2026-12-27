/**
 * Sim_Worker snapshot decoder (split from simProtocol.js).
 * Relative imports only (worker scope).
 * @module sim/simProtocolDecode
 */
import {
  H,
  OBS_LEN,
  ATOM_STRIDE,
  BOND_STRIDE,
  TRANS_STRIDE,
  EVENT_STRIDE,
  COMP_STRIDE,
  PARTICLE_STRIDE,
  headerLen,
  snapshotVersion,
} from './simProtocolLayout.js';
import { RAY_STRIDE, TRACK_STRIDE } from './simProtocolTracks.js';

/**
 * @typedef {object} Snapshot
 * @property {number} epoch  Count of reset/load commands applied in the worker.
 * @property {number} frame  Frames stepped since the scene was loaded.
 * @property {number} seq  Publish sequence number.
 * @property {number} cmdSeq  Sequence number of the last command applied.
 * @property {number[]} box  [W, H, D] in pm.
 * @property {number} stepsPerSec
 * @property {number} formed  Bond-formed events since load.
 * @property {number} broken  Bond-broken events since load.
 * @property {boolean} paused
 * @property {number} speed  Speed multiplier (Infinity = unlimited).
 * @property {boolean} align
 * @property {number} reportOff
 * @property {number} reportOn
 * @property {Float64Array} obs
 * @property {number} nAtoms
 * @property {Float64Array} atoms  stride ATOM_STRIDE
 * @property {number} nBonds
 * @property {Float64Array} bonds  stride BOND_STRIDE
 * @property {number} nTrans
 * @property {Float64Array} trans  stride TRANS_STRIDE
 * @property {number} nEvents
 * @property {Float64Array} events  stride EVENT_STRIDE
 * @property {number} version  Layout version (1, 2 or 3).
 * @property {number} bathTemp  The kernel's Bath_Target in K (`H.BATH_T`, task
 *   15.23); NaN in a version-1 or version-2 snapshot, or from a Wasm_Build
 *   without `wasm_get_bath_temp`.
 * @property {Float64Array | null} comp  stride COMP_STRIDE, one record per atom
 *   record in the same order; null in a version-1 snapshot.
 * @property {number} nParticles  Live Radiation_Particles; 0 in a version-1 snapshot.
 * @property {Float64Array | null} particles  stride PARTICLE_STRIDE, `[id, kind,
 *   x, y, z, ke]` (`PARTICLE_F`, kinds `PARTICLE_KINDS`, ke in keV) in
 *   ascending id (subatomic task 3.5); null in a version-1 snapshot.
 * @property {boolean} subatomic  The Subatomic_Layer is on (`H.SUBATOMIC`);
 *   false in a version-1 snapshot.
 * @property {number} nTrackVerts  Track vertices since the previous snapshot (task 3.27).
 * @property {Float64Array | null} trackVerts  stride TRACK_STRIDE, `[id, x, y, z,
 *   ke, flags]` (`TRACK_F`, `TRACK_FLAG`), each frame's in step order; null in
 *   a version-1 snapshot, empty from a writer before task 3.27.
 * @property {number} nPhotonRays  Photon_Rays since the previous snapshot.
 * @property {Float64Array | null} photonRays  stride RAY_STRIDE, `[x0, y0, z0, x1,
 *   y1, z1, eEv, flags]` (`RAY_F`, `RAY_FLAG`); null in a version-1 snapshot.
 */

/**
 * Decode a snapshot of version 1, 2 or 3. The typed arrays are subarray
 * views into `buf`: copy them if the buffer can be overwritten before use.
 * Every field of a version-1 snapshot keeps its name and meaning; version 2
 * adds `comp`, `particles` and (task 3.27) `trackVerts` and `photonRays`,
 * which are null for a version-1 snapshot (Req 5.2). Version 3 (task 15.23)
 * adds `bathTemp` in a 25th header float, so its blocks start one float
 * later (`headerLen`); `H.VERSION` is index 20 in every version.
 * A later version that appends further blocks decodes as version 3.
 * @param {Float64Array} buf
 * @returns {Snapshot}
 */
export function decodeSnapshot(buf) {
  const version = snapshotVersion(buf);
  const nAtoms = buf[H.N_ATOMS];
  const nBonds = buf[H.N_BONDS];
  const nTrans = buf[H.N_TRANS];
  const nEvents = buf[H.N_EVENTS];
  let o = headerLen(version);
  const take = (n) => {
    const v = buf.subarray(o, o + n);
    o += n;
    return v;
  };
  const obs = take(OBS_LEN);
  const atoms = take(nAtoms * ATOM_STRIDE);
  const bonds = take(nBonds * BOND_STRIDE);
  const trans = take(nTrans * TRANS_STRIDE);
  const events = take(nEvents * EVENT_STRIDE);
  const v2 = version >= 2;
  const nParticles = v2 ? buf[H.N_PARTICLES] : 0;
  const comp = v2 ? take(nAtoms * COMP_STRIDE) : null;
  const particles = v2 ? take(nParticles * PARTICLE_STRIDE) : null;
  const [nTrackVerts, nPhotonRays] = v2 ? [buf[H.N_TRACK_VERTS], buf[H.N_PHOTON_RAYS]] : [0, 0];
  const trackVerts = v2 ? take(nTrackVerts * TRACK_STRIDE) : null;
  const photonRays = v2 ? take(nPhotonRays * RAY_STRIDE) : null;
  const speed = buf[H.SPEED];
  return {
    epoch: buf[H.EPOCH],
    frame: buf[H.FRAME],
    seq: buf[H.SEQ],
    cmdSeq: buf[H.CMD_SEQ],
    box: [buf[H.BOX_W], buf[H.BOX_H], buf[H.BOX_D]],
    stepsPerSec: buf[H.STEPS_PER_SEC],
    formed: buf[H.FORMED],
    broken: buf[H.BROKEN],
    paused: buf[H.PAUSED] !== 0,
    speed: speed < 0 ? Infinity : speed,
    align: buf[H.ALIGN] !== 0,
    reportOff: buf[H.REPORT_OFF],
    reportOn: buf[H.REPORT_ON],
    obs,
    nAtoms,
    atoms,
    nBonds,
    bonds,
    nTrans,
    trans,
    nEvents,
    events,
    version,
    comp,
    nParticles,
    particles,
    subatomic: v2 && buf[H.SUBATOMIC] === 1,
    nTrackVerts,
    trackVerts,
    nPhotonRays,
    photonRays,
    bathTemp: version >= 3 ? buf[H.BATH_T] : NaN,
  };
}
