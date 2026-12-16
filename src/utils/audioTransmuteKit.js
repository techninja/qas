/**
 * Hand-built Snapshots and Radiation_Deliveries for the transmutation sound
 * (subatomic-expansion task 13.13; design Components 21, 22): the node tests
 * and the review clips (task 13.16) drive `audioTransmuteAudio.js` with
 * these instead of a kernel run.
 * @module utils/audioTransmuteKit
 */
import { DECAY_COLUMNS, DECAY_STRIDE } from '#sim/simCoreDecayCmds.js';
import { ATOM_F, ATOM_STRIDE, BIRTH_STRIDE, COMP_F, COMP_STRIDE } from '#sim/simProtocol.js';

/**
 * One Decay_Event row by column name (`DECAY_COLUMNS`); `parent_particle`
 * is −1 (an atom's decay) unless given.
 * @param {Record<string, number>} v
 */
export function decayRow(v) {
  const r = new Float64Array(DECAY_STRIDE);
  r[DECAY_COLUMNS.indexOf('parent_particle')] = -1;
  for (const [k, x] of Object.entries(v)) r[DECAY_COLUMNS.indexOf(k)] = x;
  return r;
}

/**
 * A Radiation_Delivery at `frame` of `rows` (Decay_Event rows) and `births`
 * (`[id, kind code, keV, x, y, z]` each).
 * @param {Float64Array[]} rows @param {{ frame?: number, epoch?: number, births?: number[][] }} [o]
 */
export function delivery(rows, { frame = 10, epoch = 1, births = [] } = {}) {
  return {
    ...{ epoch, frame, n: frame, trackVerts: new Float64Array(0), nTrackVerts: 0 },
    ...{ photonRays: new Float64Array(0), nPhotonRays: 0 },
    births: Float64Array.from(births.flatMap((b) => b.slice(0, BIRTH_STRIDE))),
    nBirths: births.length,
    decayEvents: Float64Array.from(rows.flatMap((r) => [...r])),
    nDecay: rows.length,
    ...{ captureEvents: new Float64Array(0), nCapture: 0 },
    ...{ interactEvents: new Float64Array(0), nInteract: 0 },
  };
}

/**
 * A version-2 Snapshot of atoms `[id, z, n, x?, y?, z?]` (pm; default at
 * (1000, 600, 0)) at `frame`, with only the fields the audio reads.
 * @param {number[][]} list @param {number} [frame] @param {number} [epoch]
 */
export function compSnapshot(list, frame = 10, epoch = 1) {
  const atoms = new Float64Array(list.length * ATOM_STRIDE);
  const comp = new Float64Array(list.length * COMP_STRIDE);
  list.forEach(([id, z, n, x = 1000, y = 600, w = 0], k) => {
    atoms[k * ATOM_STRIDE + ATOM_F.ID] = id;
    atoms.set([x, y, w], k * ATOM_STRIDE + ATOM_F.X);
    comp[k * COMP_STRIDE + COMP_F.Z] = z;
    comp[k * COMP_STRIDE + COMP_F.N] = n;
  });
  return { epoch, frame, version: 2, nAtoms: list.length, atoms, comp, box: [2000, 1200, 400] };
}
