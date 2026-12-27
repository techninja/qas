/**
 * The tonal aggregation strum (design §26, Req 33.8, 33.9): the one voice of
 * a busy Event_Aggregation bin, superseding Req 23.9's noise grain. A strum
 * is a quick roll of STRUM_NOTES.min–max Consonance_Scale notes drawn from
 * the Element_Notes of the bin's elements (the atoms its bond events and
 * collisions name), in each element's block timbre, so a dense region sounds
 * like a soft harp or glockenspiel roll instead of a rush of noise.
 *
 * - Notes: the bin's elements by count (each at its most populous isotope,
 *   `elementCensus`), one Element_Note each in its timbre, then those
 *   notes' octaves (up one, down one, up two, …) until the roll has its
 *   size; every note lies in STRUM_BAND, which holds five of every pitch
 *   class. An octave keeps the pitch class, so every note stays on the
 *   scale and on one of the elements' notes.
 * - Size: 3 notes at STRUM_RATE_REF (two events in one 60 Hz frame), one
 *   more per doubling of the rate, at most 5.
 * - Roll: the notes start STRUM_SPREAD / (n − 1) apart (40, 27 or 20 ms),
 *   upward for a bin of formed bonds and collisions, downward when broken
 *   bonds are the majority (a break sounds lower, as a bond note does).
 * - Level: the note peaks sum to STRUM_PEAK, under a typical bond note's peak.
 *
 * Pure: `strumTone` builds the record that `audioStrumVoice.js` plays.
 * @module utils/audioStrum
 */
import { elementCensus } from '#utils/audioChord.js';
import { elementMidi, elementTimbre } from '#utils/audioElement.js';
import { keyOf, noteToFreq } from '#utils/audioScale.js';

/** Fewest and most notes in a strum. */
export const STRUM_NOTES = Object.freeze({ min: 3, max: 5 });
/** Bin rate (events/s) of a STRUM_NOTES.min-note strum; each doubling adds a note. */
export const STRUM_RATE_REF = 120;
/** Seconds from the first note's onset to the last's. */
export const STRUM_SPREAD = 0.08;
/**
 * The sum of the note peaks: 4.4 dB under a typical bond note's peak (0.10 at
 * 400 kJ/mol, `audioNotes.js`), and the staggered notes never all peak at once.
 */
export const STRUM_PEAK = 0.06;
/** Each note's envelope: a 4 ms pluck that decays to 30 % and rings out (0.30 s). */
export const STRUM_ENV = Object.freeze({
  attack: 0.004,
  decay: 0.1,
  sustain: 0.3,
  hold: 0,
  release: 0.2,
});
/** The notes' MIDI range [lo, hi): C2–B6, five octaves, so any pitch class has five notes. */
export const STRUM_BAND = Object.freeze({ lo: 36, hi: 96 });
/** Octave offsets (semitones) tried in turn to fill the roll: nearest first, up before down. */
const OCTAVES = Object.freeze([0, 12, -12, 24, -24, 36, -36, 48, -48]);

/**
 * @typedef {{ midi: number, freq: number, timbre: import('#utils/audioTimbre.js').Timbre }} StrumNote
 * @typedef {StrumNote & { at: number }} RolledNote
 * @typedef {{ freq: number, peak: number, env: import('#utils/audioTone.js').Adsr,
 *   noteEnv: import('#utils/audioTone.js').Adsr, notes: RolledNote[] }} Strum
 */

/** Notes in the strum of a bin at `rate` events/s. @param {number} rate */
export function strumSize(rate) {
  const more = rate > STRUM_RATE_REF ? Math.floor(Math.log2(rate / STRUM_RATE_REF)) : 0;
  return Math.min(STRUM_NOTES.max, STRUM_NOTES.min + more);
}

/**
 * The `n` notes of a strum over a census of elements, ascending: the
 * elements' Element_Notes, most abundant first, then their octaves in
 * STRUM_BAND. With no known element the roll is built on the key's tonic.
 * @param {readonly { el: number, mass: number, count: number }[]} elements
 * @param {number} [n]
 * @param {unknown} [scale]
 * @param {unknown} [key]
 * @returns {StrumNote[]}
 */
export function strumNotes(elements, n = STRUM_NOTES.min, scale, key) {
  /** @type {{ midi: number, timbre: any }[]} */
  const base = [];
  for (const e of elementCensus(elements)) {
    const midi = elementMidi(e.el, e.mass, scale, key);
    if (Number.isFinite(midi) && !base.some((b) => b.midi === midi))
      base.push({ midi, timbre: elementTimbre(e.el) });
  }
  if (!base.length) base.push({ midi: 60 + keyOf(key), timbre: 'sine' });
  const size = Math.min(STRUM_NOTES.max, Math.max(STRUM_NOTES.min, Math.floor(n) || 0));
  /** @type {{ midi: number, timbre: any }[]} */
  const notes = [];
  for (const o of OCTAVES)
    for (const b of base) {
      const midi = b.midi + o;
      const fits = midi >= STRUM_BAND.lo && midi < STRUM_BAND.hi;
      if (notes.length < size && fits && !notes.some((x) => x.midi === midi))
        notes.push({ midi, timbre: b.timbre });
    }
  notes.sort((a, b) => a.midi - b.midi);
  return notes.map(({ midi, timbre }) => ({ midi, freq: noteToFreq(midi), timbre }));
}

/** Whether a bin's roll goes up: broken bonds are not the majority. @param {readonly { kind: string }[]} events */
export const rollsUp = (events) =>
  events.filter((e) => e.kind === 'broken').length * 2 <= events.length;

/**
 * The strum of one busy bin. `env` spans the whole roll (first onset to last
 * release) so the Voice_Budget holds the voice until the roll ends; each
 * note plays `noteEnv` from its offset `at` (s).
 * @param {{ rate: number, events: readonly { kind: string, ids?: number[] }[] }} bin
 * @param {readonly { el: number, mass: number, count: number }[]} elements  the bin's
 *   elements (`audioStrumGate.js` `binElements`)
 * @param {unknown} [scale]
 * @param {unknown} [key]
 * @returns {Strum}
 */
export function strumTone(bin, elements, scale, key) {
  const asc = strumNotes(elements, strumSize(bin.rate), scale, key);
  const order = rollsUp(bin.events) ? asc : asc.reverse();
  const gap = order.length > 1 ? STRUM_SPREAD / (order.length - 1) : 0;
  const notes = order.map((note, k) => ({ ...note, at: k * gap }));
  const env = { ...STRUM_ENV, hold: STRUM_ENV.hold + gap * (notes.length - 1) };
  return { freq: notes[0].freq, peak: STRUM_PEAK, env, noteEnv: STRUM_ENV, notes };
}
