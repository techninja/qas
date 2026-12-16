/**
 * The candidates of one Radiation_Delivery (subatomic-expansion task 13.10,
 * split from `audioRadiation.js` at task 13.12; Req 36.2, 36.4; design
 * Component 21): one per Particle_Birth (`births`, stride BIRTH_STRIDE, task
 * 13.1), in birth order. Pure.
 *
 * A positron's annihilation: two photon births of m_e c² (within
 * ANNIHILATION_TOL_KEV) with consecutive ids at one point are one Bell_Pair
 * in place of two pings. Each bell leans its pan by BELL_LEAN toward its
 * photon's screen x direction, read from the delivery's `PR_ANNIHILATION`
 * Photon_Ray that starts at that point (the photons walk in the frame they
 * are born, so their rays come with their births).
 * @module utils/audioRadiationCandidates
 */
import { BIRTH_F, BIRTH_STRIDE, RAY_F, RAY_FLAG, RAY_STRIDE } from '#sim/simProtocolTracks.js';
import { PARTICLE_KINDS } from '#sim/simProtocolLayout.js';
import { ME_C2_KEV } from '#utils/audioRadiationMap.js';
import { PAN_SPREAD } from '#utils/audioPan.js';

/** How near m_e c² (keV) a photon's birth energy is to be an annihilation photon. */
export const ANNIHILATION_TOL_KEV = 1e-6;
/** How far (pm) a ray's start may be from a birth point and still be its photon's. */
export const RAY_TOL_PM = 1e-6;
/** A Bell_Pair bell's pan lean toward its photon's screen x direction (of the full ±1 range). */
export const BELL_LEAN = 0.35;

/**
 * One sound to make: a birth (`kind` a `PARTICLE_KINDS` name) or a Bell_Pair
 * (`kind` 'bell', `id` its first photon's, `dirs` its photons' unit
 * directions, null where no ray was found). `ids` is the atoms it belongs to
 * (none), for `placeEvents`.
 * @typedef {{ kind: string, id: number, ke: number, x: number, y: number, z: number,
 *   ids: number[], dirs?: (number[] | null)[] }} Candidate
 */

/** Whether birth `o` of `b` is an annihilation photon. @param {ArrayLike<number>} b @param {number} o */
const annihilation = (b, o) =>
  b[o + BIRTH_F.KIND] === 0 && Math.abs(b[o + BIRTH_F.KE] - ME_C2_KEV) <= ANNIHILATION_TOL_KEV;

/**
 * The unit directions of the first two annihilation Photon_Rays of `d` that
 * start at (x, y, z), in ray order (the photons' spawn order).
 * @param {any} d @param {number} x @param {number} y @param {number} z
 */
function rayDirs(d, x, y, z) {
  const [R, n] = [d?.photonRays, d?.photonRays ? (d.nPhotonRays ?? 0) : 0];
  /** @type {(number[] | null)[]} */
  const out = [];
  for (let k = 0; k < n && out.length < 2; k++) {
    const o = k * RAY_STRIDE;
    if (!(R[o + RAY_F.FLAGS] & RAY_FLAG.ANNIHILATION)) continue;
    if (Math.hypot(R[o] - x, R[o + 1] - y, R[o + 2] - z) > RAY_TOL_PM) continue;
    const v = [0, 1, 2].map((a) => R[o + RAY_F.X1 + a] - R[o + a]);
    const len = Math.hypot(...v);
    out.push(len > 0 ? v.map((c) => c / len) : null);
  }
  return out;
}

/**
 * The candidates of one Radiation_Delivery: one per Particle_Birth in order,
 * with each annihilation photon pair joined into one Bell_Pair. A birth of
 * an unknown kind code is skipped.
 * @param {{ births?: ArrayLike<number> | null, nBirths?: number,
 *   photonRays?: ArrayLike<number> | null, nPhotonRays?: number } | null | undefined} d
 * @returns {Candidate[]}
 */
export function radiationCandidates(d) {
  const b = d?.births;
  const n = b ? Math.min(d.nBirths ?? 0, Math.floor(b.length / BIRTH_STRIDE)) : 0;
  /** @type {Candidate[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    const o = i * BIRTH_STRIDE;
    const [id, ke, x, y, z] = [b[o], b[o + BIRTH_F.KE], b[o + 3], b[o + 4], b[o + 5]];
    const kind = PARTICLE_KINDS[b[o + BIRTH_F.KIND]];
    if (!kind) continue;
    const q = o + BIRTH_STRIDE;
    const pair = i + 1 < n && annihilation(b, o) && annihilation(b, q) && b[q] === id + 1;
    if (pair && b[q + 3] === x && b[q + 4] === y && b[q + 5] === z) {
      out.push({ kind: 'bell', id, ke, x, y, z, ids: [], dirs: rayDirs(d, x, y, z) });
      i++;
    } else out.push({ kind, id, ke, x, y, z, ids: [] });
  }
  return out;
}

/**
 * A Bell_Pair's two pans: its birth point's, each leaned BELL_LEAN toward
 * its photon's screen x (the view maps world x to screen x), clamped to
 * ±PAN_SPREAD; null outside a drawn view (centred, as every voice is).
 * @param {Candidate} c @param {import('#utils/audioPan.js').Spot | undefined} spot
 */
export function bellPans(c, spot) {
  if (!spot?.placed) return null;
  const lean = (/** @type {number} */ k) => BELL_LEAN * (c.dirs?.[k]?.[0] ?? 0);
  return [0, 1].map((k) => Math.min(PAN_SPREAD, Math.max(-PAN_SPREAD, spot.pan + lean(k))));
}
