/**
 * Snapshot fixtures for the Audio_Engine node tests: a decoded Snapshot (the
 * `simProtocolDecode.js` shape) built from plain atom, bond and event lists,
 * so the event reader is tested on the same records the worker publishes.
 * @module utils/audioSnapKit
 */
import { ATOM_STRIDE, ATOM_F, OBS_LEN } from '#sim/simProtocolLayout.js';
import { OBS } from '#sim/wasmBridgeViews.js';

/**
 * One atom: id, element index, mass (u), position (pm), velocity (pm/fs).
 * @typedef {{ id: number, el?: number, mass?: number, x?: number, y?: number, z?: number,
 *   vx?: number, vy?: number, vz?: number }} AtomSpec
 */

/**
 * A decoded Snapshot. Bonds are `[id_a, id_b, De?, r0?, alpha?]` (default an
 * H–H bond); events are `[id_a, id_b, kind]` with kind +1 formed, −1 broken.
 * The Observables carry the PE `pe` and, from frame 1 on, the frame and the
 * temperature `temp` (K): a kernel frame-0 Snapshot has no temperature.
 * @param {{ epoch?: number, frame?: number, box?: number[], atoms?: AtomSpec[], bonds?: number[][],
 *   events?: number[][], formed?: number, broken?: number, pe?: number, temp?: number }} [spec]
 * @returns {import('#sim/simProtocolDecode.js').Snapshot}
 */
export function fakeSnapshot(spec = {}) {
  const { epoch = 1, frame = 1, box = [2000, 2000, 2000], atoms = [], bonds = [] } = spec;
  const { events = [], formed = 0, broken = 0, pe = 0, temp = 0 } = spec;
  const A = new Float64Array(atoms.length * ATOM_STRIDE);
  atoms.forEach((a, k) => {
    const o = k * ATOM_STRIDE;
    A[o + ATOM_F.ID] = a.id;
    A[o + ATOM_F.EL] = a.el ?? 0;
    A[o + ATOM_F.MASS] = a.mass ?? 1.008;
    [a.x, a.y, a.z, a.vx, a.vy, a.vz].forEach((v, d) => (A[o + ATOM_F.X + d] = v ?? 0));
  });
  const bondRows = bonds.map(([a, b, De = 432, r0 = 74, alpha = 1.94]) => [a, b, De, r0, alpha]);
  const obs = new Float64Array(OBS_LEN);
  obs[OBS.PE] = pe;
  if (frame > 0) [obs[OBS.FRAME], obs[OBS.T]] = [frame, temp];
  return {
    epoch,
    frame,
    seq: frame,
    cmdSeq: 0,
    box,
    stepsPerSec: 0,
    formed,
    broken,
    paused: false,
    speed: 1,
    align: false,
    reportOff: 0.25,
    reportOn: 0.55,
    obs,
    nAtoms: atoms.length,
    atoms: A,
    nBonds: bonds.length,
    bonds: Float64Array.from(bondRows.flat()),
    nTrans: 0,
    trans: new Float64Array(0),
    nEvents: events.length,
    events: Float64Array.from(events.flat()),
  };
}
