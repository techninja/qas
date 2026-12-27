/**
 * The Geiger_Counter's counting rule (subatomic-expansion task 3.13; Req 17.5,
 * 18.4; design Component 10). Pure over the Snapshot blocks: nothing here
 * calls the kernel.
 *
 * The detector is a disc of radius r about (x, y) in the box's x–y plane,
 * through the whole box depth: a cylinder, which is the disc the 2D view
 * draws. It is periodic like the box, so a disc at an edge also counts on the
 * far side. It counts a particle once, the first time its path crosses the
 * disc:
 * - a charged particle (e⁻, e⁺, α, p) by its track (`snap.trackVerts`, task
 *   3.27): the straight pieces between its vertices, joined by id within and
 *   across Snapshots, broken at a periodic face (`TRACK_FLAG.BREAK`), and
 *   forgotten at its end (`TRACK_FLAG.END`); a lone first vertex counts when
 *   it is inside;
 * - a photon by its Photon_Ray (`snap.photonRays`): each ray is one photon;
 * - a neutron not at all: it leaves no track and ionises nothing, so a
 *   Geiger–Müller tube does not see it.
 * Every crossing counts (an ideal counter, an Illustrative_Marker quantity:
 * a real tube sees nearly every charged particle but about 1 % of γ rays).
 * `snap.particles` keeps the join bounded: a particle no longer live is
 * dropped from it.
 * @module sim/geigerCount
 */
import { TRACK_FLAG, TRACK_F, RAY_F, RAY_STRIDE, TRACK_STRIDE } from './simProtocolTracks.js';
import { PARTICLE_STRIDE } from './simProtocolLayout.js';

/** @typedef {{ x: number, y: number, r: number }} Disc  box pm */
/** @typedef {{ id: number, kind: 'charged' | 'photon', keV: number }} GeigerHit  id -1: a photon */

/** Joined track ends kept at most before the not-live ones are dropped. */
const JOIN_MAX = 256;

/**
 * True when the segment a→b (box pm) passes within `d.r` of the disc centre or
 * one of its periodic images in a W × H box.
 * @param {number} ax @param {number} ay @param {number} bx @param {number} by
 * @param {Disc} d @param {number} W @param {number} H
 */
export function crossesDisc(ax, ay, bx, by, d, W, H) {
  const ex = bx - ax;
  const ey = by - ay;
  const len2 = ex * ex + ey * ey;
  for (const ox of W > 0 ? [-W, 0, W] : [0]) {
    for (const oy of H > 0 ? [-H, 0, H] : [0]) {
      const cx = d.x + ox - ax;
      const cy = d.y + oy - ay;
      const t = len2 > 0 ? Math.max(0, Math.min(1, (cx * ex + cy * ey) / len2)) : 0;
      if (Math.hypot(cx - t * ex, cy - t * ey) <= d.r) return true;
    }
  }
  return false;
}

/**
 * A counter over the disc `d` in a box `[W, H, D]`; `take(snap)` returns the
 * Snapshot's new hits, each particle once.
 * @param {Disc} d @param {number[]} box
 */
export function createGeigerCount(d, box) {
  const [W, H] = box;
  /** @type {Map<number, [number, number]>} id → the last vertex of its open track */
  const last = new Map();
  /** @type {Set<number>} ids counted whose track is still open */
  const counted = new Set();

  /** Drop the joins of particles that are no longer live (a lost END vertex). */
  function prune(/** @type {Float64Array | null} */ P, /** @type {number} */ n) {
    if (last.size <= JOIN_MAX) return;
    const live = new Set();
    for (let k = 0; k < n; k++) live.add(P ? P[k * PARTICLE_STRIDE] : -1);
    for (const id of [...last.keys()]) {
      if (!live.has(id)) {
        last.delete(id);
        counted.delete(id);
      }
    }
  }

  return {
    /** @param {import('./simProtocolDecode.js').Snapshot} snap @returns {GeigerHit[]} */
    take(snap) {
      /** @type {GeigerHit[]} */
      const hits = [];
      const V = snap.trackVerts;
      for (let k = 0; V && k < snap.nTrackVerts; k++) {
        const o = k * TRACK_STRIDE;
        const [id, x, y, flags] = [
          V[o],
          V[o + TRACK_F.X],
          V[o + TRACK_F.X + 1],
          V[o + TRACK_F.FLAGS],
        ];
        const joined = flags & (TRACK_FLAG.START | TRACK_FLAG.BREAK) ? null : last.get(id);
        const [ax, ay] = joined ?? [x, y];
        if (crossesDisc(ax, ay, x, y, d, W, H) && !counted.has(id)) {
          counted.add(id);
          hits.push({ id, kind: 'charged', keV: V[o + TRACK_F.KE] });
        }
        if (flags & TRACK_FLAG.END) {
          last.delete(id);
          counted.delete(id);
        } else last.set(id, [x, y]);
      }
      const R = snap.photonRays;
      for (let k = 0; R && k < snap.nPhotonRays; k++) {
        const o = k * RAY_STRIDE;
        const [x0, y0, x1, y1] = [R[o], R[o + 1], R[o + RAY_F.X1], R[o + RAY_F.X1 + 1]];
        if (crossesDisc(x0, y0, x1, y1, d, W, H))
          hits.push({ id: -1, kind: 'photon', keV: R[o + RAY_F.E_EV] / 1000 });
      }
      prune(snap.particles, snap.nParticles);
      return hits;
    },
    /** Open track joins (tests). */
    joins: () => last.size,
  };
}
