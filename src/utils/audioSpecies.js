/**
 * The per-species voice (design §12, Req 23.2): one quiet sine per species
 * present (an element at one isotope mass), pitched at the species'
 * vibrational frequency scaled into the audible band (`speciesPitch`, so a
 * heavier isotope sounds lower) and levelled by its share of the atoms. Only
 * the MAX_SPECIES most populous species sound, and their summed gain stays
 * at most SPECIES_PEAK·√MAX_SPECIES, so the voice stays subtle.
 *
 * The pitch is left unquantised: quantising is non-decreasing, so it could
 * put two isotopes on one degree and lose the isotope shift. The voices sit
 * on the ambience submix, outside the Voice_Budget. Each Snapshot re-arms
 * them; with no Snapshot for SPECIES_HOLD (a paused sim, audio toggled off)
 * they fade on their own.
 * @module utils/audioSpecies
 */
import { ATOM_STRIDE, ATOM_F } from '#sim/simProtocolLayout.js';
import { speciesPitch } from '#utils/audioPitch.js';

/** Most species voices at once. */
export const MAX_SPECIES = 4;
/** Gain of a species voice holding every atom. */
export const SPECIES_PEAK = 0.04;
/** Seconds a voice holds without a new Snapshot before it fades. */
export const SPECIES_HOLD = 0.4;
/** Gain glide and fade time constants, s. */
const GLIDE = 0.08;
const FADE = 0.15;

/**
 * Species in a Snapshot, most populous first (ties by element, then mass).
 * @param {import('#sim/simProtocolDecode.js').Snapshot} snap
 * @returns {{ key: string, el: number, mass: number, count: number }[]}
 */
export function speciesCensus(snap) {
  const map = new Map();
  for (let k = 0; k < snap.nAtoms; k++) {
    const o = k * ATOM_STRIDE;
    const [el, mass] = [snap.atoms[o + ATOM_F.EL], snap.atoms[o + ATOM_F.MASS]];
    const key = `${el}:${mass.toFixed(3)}`;
    const s = map.get(key) ?? map.set(key, { key, el, mass, count: 0 }).get(key);
    s.count++;
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.el - b.el || a.mass - b.mass);
}

/**
 * The voice targets: the most populous species, each at its pitch and at
 * SPECIES_PEAK·√share.
 * @param {ReturnType<typeof speciesCensus>} census
 * @param {number} [max]
 * @returns {{ key: string, freq: number, gain: number }[]}
 */
export function speciesVoices(census, max = MAX_SPECIES) {
  const total = census.reduce((s, c) => s + c.count, 0);
  return census.slice(0, max).map((c) => ({
    key: c.key,
    freq: speciesPitch(c.mass),
    gain: SPECIES_PEAK * Math.sqrt(c.count / total),
  }));
}

/**
 * A bank of species voices into `dest`.
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} dest
 */
export function createSpeciesBank(ctx, dest) {
  /** @type {Map<string, { osc: OscillatorNode, amp: GainNode }>} */
  const live = new Map();
  /** @param {{ osc: OscillatorNode, amp: GainNode }} v @param {number} now */
  const release = (v, now) => {
    v.amp.gain.cancelScheduledValues(now);
    v.amp.gain.setTargetAtTime(0, now, FADE);
    v.osc.stop(now + 6 * FADE);
  };
  return {
    /** Sounding voices. */
    get size() {
      return live.size;
    },
    /**
     * Glide to the newest targets; voices of species that left fade out.
     * @param {ReturnType<typeof speciesVoices>} targets
     * @param {number} now
     */
    update(targets, now) {
      const keep = new Set(targets.map((t) => t.key));
      for (const [key, v] of live) if (!keep.has(key)) (release(v, now), live.delete(key));
      for (const t of targets) {
        let v = live.get(t.key);
        if (!v) {
          v = { osc: ctx.createOscillator(), amp: ctx.createGain() };
          v.osc.type = 'sine';
          v.osc.frequency.setValueAtTime(t.freq, now);
          v.amp.gain.value = 0;
          v.osc.connect(v.amp);
          v.amp.connect(dest);
          const { osc, amp } = v;
          osc.onended = () => (osc.disconnect(), amp.disconnect());
          osc.start(now);
          live.set(t.key, v);
        }
        v.amp.gain.cancelScheduledValues(now);
        v.amp.gain.setTargetAtTime(t.gain, now, GLIDE);
        v.amp.gain.setTargetAtTime(0, now + SPECIES_HOLD, FADE);
      }
    },
    /** Fade every voice out and stop it. @param {number} now */
    stop(now) {
      for (const v of live.values()) release(v, now);
      live.clear();
    },
  };
}
