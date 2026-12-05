/**
 * Collision events from Snapshots (design §12, Req 23.4, 23.6): the change of
 * each molecule's centre-of-mass velocity between the last two Snapshots.
 * Bonded atoms are grouped into fragments by the newest Snapshot's bonds, so
 * the internal forces of a bond cancel and a vibrating molecule does not
 * click; only an outside push (an impact, a wall, a Trap) moves its centre of
 * mass. Fragments that changed this frame (an atom in a bond event) or that
 * hold an atom the previous Snapshot did not have are skipped.
 * @module utils/audioEventsHit
 */
import { ATOM_STRIDE, ATOM_F, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { speciesWavenumber } from '#utils/audioPitch.js';

/** Smallest centre-of-mass velocity change (pm/fs, 1000 m/s) that counts as a collision. */
export const COLLISION_DV = 1;
/** Accumulator fields per fragment: mass, Σm·x (3), Σm·v now (3), Σm·v before (3). */
const F = 10;

/**
 * The velocities of a Snapshot, copied out of its (shared) buffer.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @param {Map<number, number>} index  atom id → record index
 * @returns {{ index: Map<number, number>, vel: Float64Array }}
 */
export function velocities(snap, index) {
  const vel = new Float64Array(snap.nAtoms * 3);
  for (let k = 0; k < snap.nAtoms; k++) {
    const o = k * ATOM_STRIDE + ATOM_F.VX;
    vel.set(snap.atoms.subarray(o, o + 3), k * 3);
  }
  return { index, vel };
}

/**
 * Union-find roots of the atoms over the Snapshot's bonds.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @param {Map<number, number>} index
 */
function fragmentRoots(snap, index) {
  const parent = new Int32Array(snap.nAtoms).map((_, i) => i);
  /** @param {number} i */
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let b = 0; b < snap.nBonds; b++) {
    const ka = index.get(snap.bonds[b * BOND_STRIDE]);
    const kb = index.get(snap.bonds[b * BOND_STRIDE + 1]);
    if (ka !== undefined && kb !== undefined) parent[find(ka)] = find(kb);
  }
  for (let i = 0; i < parent.length; i++) parent[i] = find(i);
  return parent;
}

/**
 * The frame's collision events.
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @param {Map<number, number>} index  atom id → record index in `snap`
 * @param {{ index: Map<number, number>, vel: Float64Array }} prev  the previous velocities
 * @param {Set<number>} [skip]  ids whose fragment is skipped (atoms in bond events)
 * @param {number} [dvMin]
 * @returns {import('#utils/audioEvents.js').SoundEvent[]}
 */
export function collisionEvents(snap, index, prev, skip = new Set(), dvMin = COLLISION_DV) {
  const n = snap.nAtoms;
  const A = snap.atoms;
  const root = fragmentRoots(snap, index);
  const acc = new Float64Array(n * F);
  const bad = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const o = k * ATOM_STRIDE;
    const g = root[k] * F;
    const p = prev.index.get(A[o + ATOM_F.ID]);
    const m = A[o + ATOM_F.MASS];
    if (p === undefined || skip.has(A[o + ATOM_F.ID]) || !(m > 0)) bad[root[k]] = 1;
    if (bad[root[k]]) continue;
    acc[g] += m;
    for (let d = 0; d < 3; d++) {
      acc[g + 1 + d] += m * A[o + ATOM_F.X + d];
      acc[g + 4 + d] += m * A[o + ATOM_F.VX + d];
      acc[g + 7 + d] += m * prev.vel[p * 3 + d];
    }
  }
  const out = [];
  for (let k = 0; k < n; k++) {
    if (root[k] !== k || bad[k]) continue;
    const g = k * F;
    const M = acc[g];
    const dv =
      Math.hypot(acc[g + 4] - acc[g + 7], acc[g + 5] - acc[g + 8], acc[g + 6] - acc[g + 9]) / M;
    if (!(dv >= dvMin)) continue;
    out.push({
      kind: /** @type {const} */ ('collision'),
      ids: [A[k * ATOM_STRIDE + ATOM_F.ID]],
      x: acc[g + 1] / M,
      y: acc[g + 2] / M,
      z: acc[g + 3] / M,
      speed: dv,
      energy: 0.5 * M * dv * dv, // kJ/mol: u·(pm/fs)² = 1 kJ/mol
      wn: speciesWavenumber(M),
    });
  }
  return out;
}
