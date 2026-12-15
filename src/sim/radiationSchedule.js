/**
 * When a placed source emits (subatomic-expansion task 3.16, the task 3.14
 * finding; design Component 10). Pure.
 *
 * A real source decays at random, so a source's emissions are a Poisson
 * process in simulated time: emission 0 goes at the frame f₀ it was placed
 * (so a new source shows at once), and each later gap is exponential with
 * the kind's mean, g_n = −ln(u_n) · 60 / rate frames (60 frames a second at
 * 1×), u_n = `u01(seed, n, K_GAP)`. The mean rate is the kind's `rate`, as
 * before, but a lone α source no longer ticks like a metronome on the
 * Geiger_Counter. The draws are keyed by the source's seed (`sourceSeed`:
 * its number in the scene and the loaded scene), so a source's schedule is a
 * fixed function of the two, whatever the timing. The Commands it sends stay
 * frame-stamped and logged, so a session still replays bit for bit.
 *
 * A Snapshot at frame f sends the emissions whose times are at most f, at
 * most `BURST_MAX`; a larger backlog (a hidden tab) is skipped, not caught
 * up. A paused run publishes no Snapshot and emits nothing.
 * @module sim/radiationSchedule
 */
import { BURST_MAX, RATE_FRAMES, sourceKind, u01 } from '#sim/radiationSources.js';

/** The draw key of an emission's gap (`emission` takes 0–2). */
export const K_GAP = 3;

/** A 32-bit key of the loaded scene: FNV-1a of its id. @param {string} id */
export function sceneKey(id) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return h | 0;
}

/** The seed of the scene's `n`-th source (from 1). @param {number} n @param {number} scene */
export const sourceSeed = (n, scene) => (Math.imul(n | 0, 0x9e3779b1) ^ scene) | 0;

/**
 * The gap before emission `n` (≥ 1) of source `s`, in frames: exponential
 * with mean RATE_FRAMES / rate.
 * @param {{ seed: number }} s @param {number} n @param {number} rate  per second at 1×
 */
export const gapFrames = (s, n, rate) => (-Math.log(u01(s.seed, n, K_GAP)) * RATE_FRAMES) / rate;

/** Each source's last computed emission: `[index, frame]`, so a schedule is walked once. */
const cursors = new WeakMap();

/**
 * The frame time of emission `n` of source `s` (f₀ for n = 0), or Infinity
 * for an unknown kind.
 * @param {import('#sim/radiationSources.js').Source} s @param {number} n
 */
export function emissionFrame(s, n) {
  const rate = sourceKind(s.kind)?.rate ?? 0;
  if (!(rate > 0)) return Infinity;
  let c = cursors.get(s);
  if (!c || c[0] > n || c[2] !== s.seed || c[3] !== s.f0) c = [0, s.f0, s.seed, s.f0];
  while (c[0] < n) c = [c[0] + 1, c[1] + gapFrames(s, c[0] + 1, rate), c[2], c[3]];
  cursors.set(s, c);
  return c[1];
}

/**
 * The emissions source `s` sends at Snapshot frame `frame` (those due and
 * not yet sent, `s.n` of them already sent or skipped), and the backlog it skips.
 * @param {import('#sim/radiationSources.js').Source} s @param {number} frame
 * @returns {{ emit: number, skip: number }}
 */
export function dueEmissions(s, frame) {
  if (!sourceKind(s.kind) || !(frame >= s.f0)) return { emit: 0, skip: 0 };
  let owed = 0;
  while (emissionFrame(s, s.n + owed) <= frame) owed++;
  return { emit: Math.min(owed, BURST_MAX), skip: Math.max(0, owed - BURST_MAX) };
}
