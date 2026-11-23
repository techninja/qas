/**
 * Sim_Worker snapshot decoder (split from simProtocol.js).
 * Relative imports only (worker scope).
 * @module sim/simProtocolDecode
 */
import {
  H,
  HEADER_LEN,
  OBS_LEN,
  ATOM_STRIDE,
  BOND_STRIDE,
  TRANS_STRIDE,
  EVENT_STRIDE,
} from './simProtocolLayout.js';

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
 */

/**
 * Decode a snapshot. The typed arrays are subarray views into `buf`: copy
 * them if the buffer can be overwritten before use.
 * @param {Float64Array} buf
 * @returns {Snapshot}
 */
export function decodeSnapshot(buf) {
  const nAtoms = buf[H.N_ATOMS];
  const nBonds = buf[H.N_BONDS];
  const nTrans = buf[H.N_TRANS];
  const nEvents = buf[H.N_EVENTS];
  let o = HEADER_LEN;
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
  };
}
