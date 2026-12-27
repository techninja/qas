/**
 * T26 water O–H onset: window, pair, and the Arrhenius onset range (split
 * from baseline.js).
 * @module scripts/validate/tests/baselineT26
 */
import { DEFINITIONS } from '../thresholds.js';
import { parseEvents } from '../parse.js';
import { REF, refEntry } from './baselineT3.js';

/** Bath temperatures of the T26 onset sweep (the former T3 sweep). */
export const T26_TEMPS = Object.freeze([500, 1000, 1500, 2000, 2500, 3000, 3500]);
/** T26 window (frames) and counted pair: the approved T3 onset definition of 2026-11-23. */
export const T26_FRAMES = DEFINITIONS.T3.old.frames;
export const T26_PAIR = DEFINITIONS.T3.old.pair;
/** Frame length (fs): `metrics.js` `FRAME_FS`, 6 substeps of 0.25 fs. */
const FRAME_FS = 1.5;
/** O–H bonds in `water_cluster` (15 H₂O; the T1 bond count). */
export const T26_N_BONDS = 30;
/**
 * Element of a `water_cluster` slot: the scene packs H,O,H triplets, so O
 * sits at slots 1, 4, 7, … (the same layout T7 reads).
 * @param {number} i
 */
export const waterSym = (i) => (i % 3 === 1 ? 'O' : 'H');
/** Sorted pair key (`H-O`) of two `water_cluster` slots. @param {number} i @param {number} j */
const waterPair = (i, j) => [waterSym(i), waterSym(j)].sort().join('-');
/** True if `stderr` has a BROKEN `--events` line for an `H-O` pair. @param {string} stderr */
export const brokeOH = (stderr) =>
  parseEvents(stderr).some((e) => e.kind === 'BROKEN' && waterPair(e.i, e.j) === T26_PAIR);

const R_KJ = 0.0083144626;
const C_CM_PER_S = 2.99792458e10;
/** Poisson means bounding a plausible first break: below P_LO a break in the window is too early, above P_HI one should have been seen. */
export const T26_N_LO = 0.05;
export const T26_N_HI = 20;
/**
 * Expected number of O–H breaks in the window at `T` (simple Arrhenius /
 * one-oscillator RRK): n(T) = N·τ·ν·exp(−D_e/RT), ν = c·ω̃ of `bond.H-O.omega`.
 * @param {number} T @param {{ De: number, nu: number, tau: number, n: number }} p
 */
export const expectedBreaks = (T, p) => p.n * p.tau * p.nu * Math.exp(-p.De / (R_KJ * T));
/** Temperature where n(T) = `n0`: T = D_e / (R ln(N τ ν / n0)). */
export const onsetTemp = (n0, p) => p.De / (R_KJ * Math.log((p.n * p.tau * p.nu) / n0));
/** Arrhenius parameters from the Reference_Dataset and the T26 window. */
export function t26Params(doc = REF) {
  return {
    De: refEntry('bond.H-O.D', doc).value,
    nu: refEntry('bond.H-O.omega', doc).value * C_CM_PER_S,
    tau: T26_FRAMES * FRAME_FS * 1e-15,
    n: T26_N_BONDS,
  };
}
export const T26_P = t26Params();
export const T26_RANGE = Object.freeze([onsetTemp(T26_N_LO, T26_P), onsetTemp(T26_N_HI, T26_P)]);
