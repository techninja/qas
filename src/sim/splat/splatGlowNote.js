/**
 * The console note of a fall to the plain glow (canvas-first-ui task 31.1, Req 41.6; design
 * §34), pure: its words from the orbital layer's `state()` (sandboxOrbitals.js), and the latch
 * that logs it once, on the first fall to the glow because the atoms are over
 * `CANVAS_SPLAT_MAX_ATOMS` without WebGPU. The device-loss note is the layer's own (`onLost`).
 * Since task 31.3 the Canvas_LOD draws over the limit while its budget holds, so the fall is
 * the Canvas_LOD's: `lodGlowNote`, logged each time a budget latches over.
 * @module sim/splat/splatGlowNote
 */
import { glowForCount, gpuStatus } from '#sim/splat/splatStatus.js';

/** @typedef {import('#sim/splat/splatStatus.js').OrbitalState} OrbitalState */

/**
 * The console note of a fall to the plain glow by atom count, or '' for any other state.
 * @param {OrbitalState | null | undefined} s
 */
export function glowNote(s) {
  // Not while the Canvas fallback is being built (the Canvas_LOD may follow), nor for a fall
  // from the Canvas_LOD, which has its own note (`lodGlowNote`, task 31.3).
  if (!s?.fallback || !glowForCount(s) || s.lodOver) return '';
  const g = gpuStatus(s);
  const hint = s.secure ? '' : '; WebGPU needs https or localhost';
  return (
    `[qas] orbital clouds: plain glow, ${s.atoms} atoms > CANVAS_SPLAT_MAX_ATOMS (${s.max}) ` +
    `and WebGPU ${g.status}: ${g.why}${hint}`
  );
}

/**
 * The console note of a fall from the Canvas_LOD's clouds to the plain glow because its frame
 * budget does not hold (task 31.3, Req 41.5, 41.6), logged each time the budget latches over.
 * @param {OrbitalState} s
 */
export function lodGlowNote(s) {
  const g = gpuStatus(s);
  return (
    `[qas] orbital clouds: plain glow, the Canvas_LOD is over its frame budget ` +
    `(${s.lodOver}); ${s.atoms} atoms > CANVAS_SPLAT_MAX_ATOMS (${s.max}) ` +
    `and WebGPU ${g.status}: ${g.why}`
  );
}

/**
 * A latch that logs `glowNote` the first time it is not empty, and never again.
 * @param {(msg: string) => void} log
 * @returns {(read: () => OrbitalState) => void}  called with a state reader each glow frame
 */
export function glowNoteOnce(log) {
  let said = false;
  return (read) => {
    if (said) return;
    const msg = glowNote(read());
    if (!msg) return;
    said = true;
    log(msg);
  };
}
