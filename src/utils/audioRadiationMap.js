/**
 * The Energy_Pitch_Map (subatomic-expansion task 13.10; Req 36.5, 36.9;
 * design Component 21, D22): the pitch of one Radiation_Voice from its
 * particle's kind and kinetic energy. Pure.
 *
 * Each kind has an energy band and a pitch band (RADIATION_BANDS). log₁₀ E
 * maps linearly onto the MIDI note between the band edges and is clamped
 * outside them, then snaps to the nearest degree of the Consonance_Scale in
 * its key (`nearestDegree`, which keeps the order). Photons use a piecewise
 * wavelength map below 1 keV: 750…380 nm spans C2…C3 and 380…10 nm spans
 * C3…C4, so visible and ultraviolet emission lines have distinct tones;
 * 10 nm…1 keV holds at C4 and the existing X/γ map continues from there.
 * A degree that falls outside the pitch band, as an edge can in a scale
 * without that edge's note, moves to the nearest degree inside it, so every
 * pitch is a degree in the band and the map is non-decreasing in energy
 * within a kind (Property 30).
 *
 * In the default C major pentatonic: 511 keV is C6, 661.7 keV D6, 1274.5
 * keV E6 and 2224.6 keV G6; a ³H β (5.7 keV) is G4 and a ⁹⁰Sr β (196 keV)
 * A5; the ²⁴¹Am α is D3, ²⁹⁴Og's and ²⁹⁰Lv's are G3 and ²⁸⁶Fl's E3.
 * @module utils/audioRadiationMap
 */
import { keyOf, nearestDegree, noteToFreq, scaleOf } from '#utils/audioScale.js';

/** m_e c² (keV, CODATA 2018): an annihilation photon's energy and the Bell_Pair's pitch. */
export const ME_C2_KEV = 510.99895;

/**
 * One kind's band: energies `e0`…`e1` (keV) onto MIDI notes `n0`…`n1`.
 * @typedef {{ e0: number, e1: number, n0: number, n1: number, slope: number }} Band
 */
/**
 * A band, `slope` in semitones per decade.
 * @param {number} e0 @param {number} e1 @param {number} n0 @param {number} n1
 * @returns {Readonly<Band>}
 */
const band = (e0, e1, n0, n1) =>
  Object.freeze({ e0, e1, n0, n1, slope: (n1 - n0) / Math.log10(e1 / e0) });
/** The electrons' and positrons' band: 1 keV → C4 … 10 MeV → C7, 9 per decade. */
const LIGHT = band(1, 1e4, 60, 96);
/** hc in keV·nm (CODATA 2018), used to sonify a photon line by wavelength. */
export const HC_KEV_NM = 1.2398419843320026;
/**
 * The photon map's piecewise anchors, in increasing energy. Visible red to
 * violet spans C2…C3; ultraviolet through 10 nm spans C3…C4; soft X-rays
 * hold C4 to 1 keV, where the existing C4…C7 X/γ map begins.
 */
export const PHOTON_LINE_POINTS = Object.freeze([
  Object.freeze({ keV: HC_KEV_NM / 750, note: 36 }),
  Object.freeze({ keV: HC_KEV_NM / 380, note: 48 }),
  Object.freeze({ keV: HC_KEV_NM / 10, note: 60 }),
  Object.freeze({ keV: 1, note: 60 }),
  Object.freeze({ keV: 1e4, note: 96 }),
]);

/** The bands by `PARTICLE_KINDS` name. */
export const RADIATION_BANDS = Object.freeze({
  /** 2 MeV → A2 (110 Hz) … 20 MeV → A3 (220 Hz): 12 per decade. */
  alpha: band(2000, 20000, 45, 57),
  electron: LIGHT,
  positron: LIGHT,
  /** 750 nm → C2 … 10 nm → C4; C4 at 1 keV … C7 at 10 MeV. */
  photon: band(PHOTON_LINE_POINTS[0].keV, 1e4, 36, 96),
  /** 10 meV → C3 (131 Hz) … 10 MeV → C4 (262 Hz): 1.33 per decade. */
  neutron: band(1e-5, 1e4, 48, 60),
  /** 10 keV → C3 (131 Hz) … 100 MeV → C5 (523 Hz): 6 per decade. */
  proton: band(10, 1e5, 48, 72),
});
/** @typedef {keyof typeof RADIATION_BANDS} RadiationKind */

/** The band of `kind`, or null for an unknown kind. @param {unknown} kind @returns {Band | null} */
export const bandOf = (kind) =>
  typeof kind === 'string' && Object.hasOwn(RADIATION_BANDS, kind)
    ? RADIATION_BANDS[/** @type {RadiationKind} */ (kind)]
    : null;

/**
 * The unquantised photon note at `keV`, interpolated in log energy between
 * the wavelength anchors. A non-positive or NaN energy takes the red edge.
 * @param {number} keV
 */
function photonBandNote(keV) {
  const first = PHOTON_LINE_POINTS[0];
  if (!(keV > first.keV)) return first.note;
  for (let i = 1; i < PHOTON_LINE_POINTS.length; i++) {
    const [lo, hi] = [PHOTON_LINE_POINTS[i - 1], PHOTON_LINE_POINTS[i]];
    if (keV > hi.keV) continue;
    if (lo.note === hi.note) return lo.note;
    const u = Math.log10(keV / lo.keV) / Math.log10(hi.keV / lo.keV);
    return lo.note + (hi.note - lo.note) * u;
  }
  return PHOTON_LINE_POINTS.at(-1).note;
}

/**
 * The unquantised MIDI note of `kind` at `keV`: log-linear in the band,
 * clamped to its edges (a non-positive or NaN energy is the low edge); NaN
 * for an unknown kind. A photon follows `PHOTON_LINE_POINTS`.
 * @param {string} kind @param {number} keV
 */
export function bandNote(kind, keV) {
  const b = bandOf(kind);
  if (!b) return NaN;
  if (kind === 'photon') return photonBandNote(keV);
  const u = keV > 0 ? Math.log10(keV / b.e0) / Math.log10(b.e1 / b.e0) : 0;
  return b.n0 + (b.n1 - b.n0) * Math.min(1, Math.max(0, u));
}

/** Whether MIDI note `n` is a degree of `scale` in `key`. @param {number} n @param {unknown} scale @param {unknown} key */
const isDegree = (n, scale, key) => scaleOf(scale).includes((((n - keyOf(key)) % 12) + 12) % 12);

/**
 * The Radiation_Voice's MIDI note: `bandNote` snapped to the nearest scale
 * degree, then moved inside the band (the highest degree at or below its
 * top, or the lowest at or above its bottom). NaN for an unknown kind.
 * @param {string} kind @param {number} keV @param {unknown} [scale] @param {unknown} [key]
 */
export function radiationNote(kind, keV, scale, key) {
  const b = bandOf(kind);
  if (!b) return NaN;
  const n = nearestDegree(bandNote(kind, keV), scale, key);
  if (n >= b.n0 && n <= b.n1) return n;
  // Every band spans at least an octave, so a degree lies inside it.
  let d = n > b.n1 ? b.n1 : b.n0;
  while (!isDegree(d, scale, key)) d += n > b.n1 ? -1 : 1;
  return d;
}

/**
 * The Radiation_Voice's pitch (Hz): the Energy_Pitch_Map.
 * @param {string} kind @param {number} keV @param {unknown} [scale] @param {unknown} [key]
 */
export const radiationPitch = (kind, keV, scale, key) =>
  noteToFreq(radiationNote(kind, keV, scale, key));

/** The pitch band of `kind` (Hz): [bottom, top]; NaNs for an unknown kind. @param {string} kind */
export function pitchBand(kind) {
  const b = bandOf(kind);
  return b ? [noteToFreq(b.n0), noteToFreq(b.n1)] : [NaN, NaN];
}
