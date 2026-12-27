/** Radiation review clip constants and source spectra. */
import { betaKeV } from '#sim/radiationSources.js';

/** The radiation clips' default folder (never staged). */
export const RAD_CLIP_DIR = '.check/audio-clips-radiation';
/** The first sound (s), seconds between two ladder steps, and between two kinds. */
export const LEAD = 0.25;
export const RAD_STEP = 0.4;
export const KIND_GAP = 1;
/** The kinds in clip order (`PARTICLE_KINDS` names). */
export const KIND_ORDER = Object.freeze(['alpha', 'electron', 'positron', 'photon', 'neutron', 'proton']); // prettier-ignore
const DECADES = [1, 10, 100, 1000, 10000];
/** Each kind's energy ladder (keV), across its radiation band. */
export const LADDERS = Object.freeze({
  ...{ alpha: [2000, 4000, 6000, 10000, 20000], electron: DECADES, positron: DECADES },
  ...{ photon: DECADES, neutron: [2.5e-5, 1e-3, 1, 1000, 10000], proton: [10, 100, 1e3, 1e4, 1e5] },
});
/** The task 5.11 wavelength examples appended to radiation-kinds. */
export const EMISSION_LINES = Object.freeze([
  Object.freeze({ name: 'H-alpha', nm: 656.281 }),
  Object.freeze({ name: 'sodium D', nm: 588.995 }),
  Object.freeze({ name: 'Lyman-alpha', nm: 121.568449 }),
]);
/** The source rates (per s) and each one's length (s). */
export const RATES = Object.freeze([1, 20, 100, 400, 2000]);
export const RATE_SECONDS = 2;
/** Each kind's source energy (keV) at the uniform draw `u`. */
export const SOURCE_KEV = Object.freeze({
  ...{ alpha: () => 5485.56, electron: (/** @type {number} */ u) => betaKeV(545.9, u) },
  ...{ positron: (/** @type {number} */ u) => betaKeV(545.7, u), photon: () => 661.657 },
  ...{ neutron: () => 4000, proton: () => 2000 },
});
/** The clips: name, length (s, the scene's), and the scene recorded for the last. */
export const RAD_CLIPS = Object.freeze([
  { name: 'radiation-kinds', radiation: true },
  { name: 'radiation-rates', radiation: true },
  { name: 'decay-motifs', radiation: true },
  { name: 'transmutations', radiation: true },
  { name: 'superheavy-chain', radiation: true, scene: 'superheavy_chain', seconds: 20, autoSpark: false }, // prettier-ignore
]);
