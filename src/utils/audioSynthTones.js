/**
 * The legacy one-shot sounds of `audioSynth.js` (`playQuantumSound`) as
 * Audio_Engine tones (split from audioSynth.js, task 17.5).
 * @module utils/audioSynthTones
 */

/**
 * The legacy sounds as tones: bond (a rising sine whose pitch rises with the
 * bond energy), break (a falling triangle), tunnel (a quick rising chirp).
 * @param {'bond'|'break'|'tunnel'} type
 * @param {number} energyKj
 * @returns {import('#utils/audioTone.js').Tone}
 */
export function legacyTone(type, energyKj) {
  if (type === 'bond') {
    const base = 260 + Math.min(400, Math.max(0, energyKj) * 0.6);
    const env = { attack: 0.004, decay: 0.08, sustain: 0.35, hold: 0.04, release: 0.12 };
    return { freq: base * 0.75, glide: 1.8, type: 'sine', peak: 0.12, env };
  }
  if (type === 'break') {
    const env = { attack: 0.004, decay: 0.08, sustain: 0.35, hold: 0.03, release: 0.12 };
    return { freq: 340, glide: 110 / 340, type: 'triangle', peak: 0.1, env };
  }
  const env = { attack: 0.003, decay: 0.05, sustain: 0.3, hold: 0.02, release: 0.08 };
  return { freq: 520, glide: 880 / 520, type: 'sine', peak: 0.09, env };
}
