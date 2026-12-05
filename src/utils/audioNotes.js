/**
 * Event notes (design §12, Req 23.3, 23.4, 23.9, 23.11, 23.18): the tone of a
 * bond form/break note, a collision click, a textured bin grain, and the
 * reaction-cue swell. Every pitch goes through `quantise`, so each lands on
 * the chosen Consonance_Scale. Pure: these build tone records for the engine.
 * @module utils/audioNotes
 */
import { keyOf, noteToFreq, quantise } from '#utils/audioScale.js';
import { toAudible } from '#utils/audioPitch.js';

/** Bond energy (kJ/mol) at half the note loudness range. */
export const BOND_E_REF = 400;
/** Peak gain of a bond note, from a weak bond to an infinitely strong one. */
export const NOTE_PEAK = Object.freeze({ min: 0.04, max: 0.16 });
/** Impact speed (pm/fs) at half the click loudness. */
export const CLICK_V_REF = 2;
export const CLICK_PEAK = 0.12;
/** Highest raw click pitch (Hz), before quantising. */
export const CLICK_MAX_HZ = 3520;
/** Bin rate (events/s) at which a texture is half as bright and dense as it gets. */
export const TEXTURE_RATE_REF = 600;
export const TEXTURE_PEAK = 0.5;

/** x/(x + ref) in [0, 1): 0 for non-positive or NaN, 1 for +∞. @param {number} x @param {number} ref */
const sat = (x, ref) => (x === Infinity ? 1 : x > 0 ? x / (x + ref) : 0);

const FORMED_ENV = Object.freeze({
  attack: 0.004,
  decay: 0.09,
  sustain: 0.35,
  hold: 0.04,
  release: 0.14,
});
const BROKEN_ENV = Object.freeze({
  attack: 0.003,
  decay: 0.06,
  sustain: 0.3,
  hold: 0.02,
  release: 0.1,
});
const CLICK_ENV = Object.freeze({
  attack: 0.002,
  decay: 0.018,
  sustain: 0,
  hold: 0,
  release: 0.01,
});
const CUE_ENV = Object.freeze({ attack: 0.25, decay: 0.3, sustain: 0.6, hold: 0.2, release: 0.8 });

/**
 * A bond form or break note. The pitch is the bond's vibrational wavenumber
 * (its type: De, α and the pair's masses) mapped to audio and quantised; a
 * break sounds an octave lower on a triangle wave and shorter. The loudness
 * rises with the bond energy.
 * @param {{ kind: string, wn: number, energy: number }} e
 * @param {unknown} [scale]
 * @param {unknown} [key]
 * @returns {import('#utils/audioTone.js').Tone}
 */
export function bondNote({ kind, wn, energy }, scale, key) {
  const broken = kind === 'broken';
  const raw = toAudible(wn);
  return {
    freq: quantise(broken ? raw / 2 : raw, scale, key),
    type: broken ? 'triangle' : 'sine',
    peak: NOTE_PEAK.min + (NOTE_PEAK.max - NOTE_PEAK.min) * sat(energy, BOND_E_REF),
    env: broken ? BROKEN_ENV : FORMED_ENV,
  };
}

/**
 * A collision click: a short triangle tick an octave above the colliding
 * fragment's pitch (a heavier fragment ticks lower), quantised, whose loudness
 * rises with the impact speed.
 * @param {{ wn: number, speed: number }} e
 * @param {unknown} [scale]
 * @param {unknown} [key]
 * @returns {import('#utils/audioTone.js').Tone}
 */
export function collisionClick({ wn, speed }, scale, key) {
  return {
    freq: quantise(Math.min(CLICK_MAX_HZ, 2 * toAudible(wn)), scale, key),
    type: 'triangle',
    peak: CLICK_PEAK * sat(speed, CLICK_V_REF),
    env: CLICK_ENV,
  };
}

/**
 * The textured voice of one busy bin (Req 23.9): a band-passed noise grain
 * whose brightness (band centre, 400 Hz to 3.2 kHz, quantised), density
 * (sustain length) and level rise with the bin rate. A complete envelope,
 * so the caller can read its length.
 * @param {{ rate: number }} bin
 * @param {unknown} [scale]
 * @param {unknown} [key]
 * @returns {{ freq: number, q: number, peak: number, env: import('#utils/audioTone.js').Adsr }}
 */
export function textureGrain({ rate }, scale, key) {
  const r = sat(rate, TEXTURE_RATE_REF);
  return {
    freq: quantise(400 * 8 ** r, scale, key),
    q: 2,
    peak: TEXTURE_PEAK * (0.4 + 0.6 * r),
    env: { attack: 0.01, decay: 0.03, sustain: 0.7, hold: 0.03 + 0.05 * r, release: 0.04 },
  };
}

/**
 * The reaction cue (Req 23.18): a soft swell on the key's root (C3 + key) and
 * the scale degree nearest a fifth above it.
 * @param {unknown} [scale]
 * @param {unknown} [key]
 * @returns {import('#utils/audioTone.js').Tone[]}
 */
export function cueChord(scale, key) {
  const root = quantise(noteToFreq(48 + keyOf(key)), scale, key);
  const fifth = quantise(root * 1.5, scale, key);
  return [
    { freq: root, type: 'sine', peak: 0.1, env: CUE_ENV },
    { freq: fifth, type: 'sine', peak: 0.07, env: CUE_ENV },
  ];
}
