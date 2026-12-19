/**
 * The page's copy of the newest Snapshot's Radiation_Particles (subatomic-expansion
 * task 3.13; Req 18.4, 18.5), for the particle sprites (`rendererParticles.js`).
 * A Snapshot's arrays are views into a buffer the worker reuses, so the
 * particle block is copied into one growing buffer, with no allocation per
 * Snapshot once it is large enough. The copy is empty while the
 * Subatomic_Layer is off (the kernel then holds no particle either) and for a
 * version-1 Snapshot. It keeps the Snapshot's frame and a generation that
 * each clear advances, the neutron trail's clock and its reset (task 15.12,
 * `neutronTrail.js`). Nothing here calls the kernel.
 * @module sim/particleMirror
 */
import { PARTICLE_STRIDE } from './simProtocolLayout.js';

const mirror = { buf: new Float64Array(0), n: 0, frame: NaN, gen: 0 };

/**
 * Copy the particle block of `snap` (`[id, kind, x, y, z, ke]` records) and its frame.
 * @param {import('./simProtocolDecode.js').Snapshot} snap
 */
export function mirrorParticles(snap) {
  const n = snap.subatomic && snap.particles ? snap.nParticles : 0;
  const len = n * PARTICLE_STRIDE;
  if (mirror.buf.length < len) mirror.buf = new Float64Array(Math.max(len, 2 * mirror.buf.length));
  if (n) mirror.buf.set(/** @type {Float64Array} */ (snap.particles).subarray(0, len));
  mirror.n = n;
  mirror.frame = Number(snap.frame);
}

/** Forget the particles (a scene load, reset, or clear): a new generation. */
export function clearParticles() {
  mirror.n = 0;
  mirror.frame = NaN;
  mirror.gen++;
}

/** The mirrored records, their count, frame and generation; the buffer is reused, so read it before the next Snapshot. */
export const mirroredParticles = () => mirror;
