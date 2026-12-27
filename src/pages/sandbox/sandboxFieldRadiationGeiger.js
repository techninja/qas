/**
 * The Geiger_Counter's page state (subatomic-expansion task 3.13; Req 17.5,
 * 18.4; design Component 10): the one detector region, its count, its count
 * rate, and the hit hook. The counting rule is `#sim/geigerCount.js`.
 *
 * - Region: a disc of GEIGER_RADIUS_PM about the tapped point, through the
 *   box depth. A tap elsewhere moves it, a tap inside removes it, and a
 *   scene load, reset, or clear (a new Snapshot epoch) removes it.
 * - Count: every particle that crosses it, once, read from the track
 *   vertices and Photon_Rays of every published Snapshot, through its
 *   Track_Delivery (`countGeiger`; task 3.28, so none is skipped).
 * - Rate: the hits in the last GEIGER_WINDOW_FRAMES frames (2 s at 1×), per
 *   second at 1×, so it is in simulated time and holds still while paused.
 * - Hook: `onGeigerHit(fn)` calls `fn` once per detected particle, after it is
 *   counted, for the Geiger click of task 3.14 (the Geiger_Channel).
 * @module pages/sandbox/sandboxFieldRadiationGeiger
 */
import { mic } from '#sim/renderCull.js';
import { createGeigerCount } from '#sim/geigerCount.js';
import { mirroredParticles } from '#sim/particleMirror.js';
import { RATE_FRAMES } from '#sim/radiationSources.js';

/** The detector's radius, pm: 1 Å, a fingertip at the Zoom_Fit of a 1600 pm box. */
export const GEIGER_RADIUS_PM = 100;
/** Frames the count rate is averaged over: 2 s at 1×. */
export const GEIGER_WINDOW_FRAMES = 120;

/** @typedef {{ x: number, y: number, z: number, r: number }} Detector  box pm */
/** @typedef {import('#sim/geigerCount.js').GeigerHit & { frame: number, epoch?: number, total: number }} GeigerEvent */

const state = {
  /** @type {Detector | null} */
  det: null,
  /** @type {ReturnType<typeof createGeigerCount> | null} */
  count: null,
  /** @type {number[]} the frames of the hits in the window, oldest first */
  frames: [],
  total: 0,
};
/** @type {Set<(e: GeigerEvent) => void>} */
const listeners = new Set();

/** The detector, or null. */
export const geiger = () => state.det;

/**
 * Place the detector at `at` (box pm) in a box `[W, H, D]`, counting from zero.
 * @param {{ x: number, y: number, z: number }} at @param {number[]} box
 */
export function placeGeiger(at, box) {
  state.det = { x: at.x, y: at.y, z: at.z, r: GEIGER_RADIUS_PM };
  state.count = createGeigerCount(state.det, box);
  state.frames = [];
  state.total = 0;
  return state.det;
}

/** Remove the detector. */
export function removeGeiger() {
  state.det = null;
  state.count = null;
  state.frames = [];
  state.total = 0;
}

/**
 * True when the box point `at` is inside the detector (minimum image in x and y).
 * @param {{ x: number, y: number }} at @param {number[]} box
 */
export function inGeiger(at, box) {
  const d = state.det;
  return !!d && Math.hypot(mic(at.x - d.x, box[0]), mic(at.y - d.y, box[1])) <= d.r;
}

/**
 * Count the hits of one Track_Delivery `d` (task 3.28: every published
 * Snapshot's vertices and rays, none skipped; a Snapshot works too) and tell
 * the listeners. A delivery carries no particle block, so the newest mirrored
 * one bounds the open joins.
 * @param {import('#sim/simCoreTracks.js').TrackDelivery
 *   | import('#sim/simProtocolDecode.js').Snapshot} d
 * @returns {number} the hits counted
 */
export function countGeiger(d) {
  if (!state.count) return 0;
  const snap = /** @type {any} */ (d);
  const m = mirroredParticles();
  const hits = state.count.take(snap.particles ? snap : { ...snap, particles: m.buf, nParticles: m.n }); // prettier-ignore
  for (const h of hits) {
    state.total++;
    state.frames.push(snap.frame);
    const e = { ...h, frame: snap.frame, epoch: snap.epoch, total: state.total };
    for (const fn of listeners) {
      try {
        fn(e);
      } catch (err) {
        console.warn('[geiger] an onGeigerHit listener failed:', err);
      }
    }
  }
  while (state.frames.length && state.frames[0] <= snap.frame - GEIGER_WINDOW_FRAMES)
    state.frames.shift();
  return hits.length;
}

/**
 * The reading at frame `frame`: the count rate per second at 1×, and the total since placed.
 * @param {number} frame
 * @returns {{ rate: number, total: number }}
 */
export function geigerReading(frame) {
  const n = state.frames.filter((f) => f > frame - GEIGER_WINDOW_FRAMES).length;
  return { rate: (n * RATE_FRAMES) / GEIGER_WINDOW_FRAMES, total: state.total };
}

/**
 * Call `fn` once per particle the Geiger_Counter detects, with its id (−1 for
 * a photon), kind ('charged' or 'photon'), keV at the hit, Snapshot frame,
 * the delivery's epoch (task 15.6: the Detector_Plot's attribution waits for
 * a store of that epoch), and the running total: the hook for the Geiger
 * click (task 3.14).
 * @param {(e: GeigerEvent) => void} fn
 * @returns {() => void} unsubscribe
 */
export function onGeigerHit(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
