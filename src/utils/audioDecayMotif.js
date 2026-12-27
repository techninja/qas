/**
 * The Decay_Motifs (subatomic-expansion task 13.13; Req 38.2, 38.3; design
 * Components 21, 22, D23): the onset each decay mode gives the decaying
 * atom's transmutation gesture. Pure: the table and the onset list, which
 * `audioTransmutePlan.js` lays on the gesture's timeline.
 *
 * | Mode (kernel code) | Onset | Then |
 * | α (0); d, t, ³He, p + α (12–15) | heavy: a 20 ms attack, with a sine an octave below for the first 60 ms | glide, Settle |
 * | β⁻ (1) | flickUp: a 15 ms note one scale degree below the old note | glide, Lift |
 * | β⁺ (2) | flickDown: a 15 ms note one degree above the old note | glide, Settle |
 * | EC (3) | swell: a 60 ms rise from silence, −3 dB | glide, Settle |
 * | IT, γ (4) | strike: two soft strikes of the element's note, 80 ms apart | nothing |
 * | n, 2n, 3n, 4n (5–8) | grace: one Isotope_Grace_Note per neutron, 40 ms apart | nothing more |
 * | p, 2p, 3p (9–11) | flickDown: one per proton | glide, Settle |
 *
 * A β-delayed decay and an Unbound_Breakup are one Decay_Event per step (the
 * kernel's `DF_DELAYED`, `DF_BREAKUP`), so their steps' onsets chain in
 * order (`onsetsOf`), at most MAX_ONSETS events of one atom, and one glide
 * follows over the net change. "Then" is the design's ending for the mode;
 * the gesture takes its ending from the Snapshot's Z change (a Lift exactly
 * when Z rose), which agrees with it for every mode's (ΔZ, ΔN).
 * @module utils/audioDecayMotif
 */
import { DECAY_MODES } from '#sim/simCoreDecayCmds.js';

/** Decay_Events of one atom whose onsets chain in one gesture, at most (design Component 22). */
export const MAX_ONSETS = 3;

/**
 * The onset shapes: `span` (s) from the onset to the next one in a chain
 * (the last onset leads straight into the body, see `audioTransmutePlan.js`);
 * a flick's `degrees` from the old note and its `dur`; the heavy onset's
 * `attack` and its sub-octave's `sub` length and `level`; the swell's `rise`
 * and `db`; the IT strikes' `gap`, `dur` and count; the grace's `dur`.
 */
export const ONSET = Object.freeze({
  heavy: Object.freeze({ attack: 0.02, sub: 0.06, level: 0.5, span: 0.06 }),
  flickUp: Object.freeze({ degrees: -1, dur: 0.015, span: 0.04 }),
  flickDown: Object.freeze({ degrees: 1, dur: 0.015, span: 0.04 }),
  swell: Object.freeze({ rise: 0.06, db: -3, span: 0.08 }),
  strike: Object.freeze({ gap: 0.08, dur: 0.12, count: 2 }),
  grace: Object.freeze({ dur: 0.04, span: 0.04 }),
});

/** @typedef {keyof typeof ONSET} OnsetName */
/** @typedef {'lift' | 'settle' | null} Ending */
/** @typedef {{ onset: OnsetName, count: number, then: Ending }} Motif */

/** @param {OnsetName} onset @param {number} count @param {Ending} then @returns {Readonly<Motif>} */
const m = (onset, count, then) => Object.freeze({ onset, count, then });

/** The Decay_Motif of each mode, by its `DECAY_MODES` name (the DE line spelling). */
export const MOTIFS = Object.freeze({
  alpha: m('heavy', 1, 'settle'),
  'beta-': m('flickUp', 1, 'lift'),
  'beta+': m('flickDown', 1, 'settle'),
  EC: m('swell', 1, 'settle'),
  gamma: m('strike', ONSET.strike.count, null),
  n: m('grace', 1, null),
  '2n': m('grace', 2, null),
  '3n': m('grace', 3, null),
  '4n': m('grace', 4, null),
  p: m('flickDown', 1, 'settle'),
  '2p': m('flickDown', 2, 'settle'),
  '3p': m('flickDown', 3, 'settle'),
  d: m('heavy', 1, 'settle'),
  t: m('heavy', 1, 'settle'),
  '3He': m('heavy', 1, 'settle'),
  'p+alpha': m('heavy', 1, 'settle'),
});

/** The isomeric transition's kernel code (`decay_modes::Mode::Gamma`): it changes neither Z nor N. */
export const IT_MODE = DECAY_MODES.indexOf('gamma');

/**
 * The Decay_Motif of kernel mode `code`, or null for an unknown code.
 * @param {number} code @returns {Readonly<Motif> | null}
 */
export function motifOf(code) {
  const name = DECAY_MODES[code];
  return name !== undefined && Object.hasOwn(MOTIFS, name) ? MOTIFS[name] : null;
}

/**
 * The onsets of one gesture's Decay_Events, in event order: each event's
 * motif onset `count` times, over the first MAX_ONSETS events (an unknown
 * mode adds none).
 * @param {readonly { mode: number }[]} decays
 * @returns {OnsetName[]}
 */
export function onsetsOf(decays) {
  /** @type {OnsetName[]} */
  const out = [];
  for (const e of decays.slice(0, MAX_ONSETS)) {
    const motif = motifOf(e.mode);
    for (let k = 0; motif && k < motif.count; k++) out.push(motif.onset);
  }
  return out;
}
