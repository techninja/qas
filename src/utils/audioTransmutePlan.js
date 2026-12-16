/**
 * The transmutation gesture plan (subatomic-expansion task 13.13; Req 38.3,
 * 39.1–39.5; design Component 22, D23). Pure: one atom's change of (Z, N),
 * with the Decay_Events paired with it, becomes the notes and the glide that
 * `audioTransmuteVoice.js` plays; the notes, the fold and the onsets are
 * `audioTransmuteNotes.js`.
 *
 * - Z changed (`glide`): the motif onsets on the old note f₀, then the body:
 *   hold f₀ 20 ms (or the heavy onset's 20 ms attack, or the swell's 60 ms
 *   rise at −3 dB), glide to f₁ over 120 ms (|ΔZ| = 1) or 180 ms, then a
 *   Lift (Z rose: 60 ms one degree above f₁ at half the level, the low-pass
 *   opening 600 → 2400 Hz) or a Settle (Z fell: 80 ms one degree below at
 *   0.4, closing 2400 → 600 Hz). The timbre crossfades from the old block
 *   timbre to the new over the glide. 6 dB under a Bond_Note. So the ending,
 *   not the direction, tells a gained proton from a lost one.
 * - Only N changed (`grace`): the Isotope_Grace_Note, 12 dB under a
 *   Bond_Note: a 40 ms grace one degree above the new note f₁ when N rose,
 *   below when N fell (one per emitted neutron, 40 ms apart), then 120 ms
 *   on f₁. A change of both Z and N plays the Z gesture.
 * - Neither, with an IT (`strikes`): two soft strikes of the note, 80 ms
 *   apart. With another decay whose change never showed (`motif`): its
 *   onsets, then 120 ms on the old note.
 * - Beyond the cap (`strumPlan`): one strum of the gestures' new notes.
 * @module utils/audioTransmutePlan
 */
import { stepDegrees } from '#utils/audioElement.js';
import { noteToFreq } from '#utils/audioScale.js';
import { envelopeLength } from '#utils/audioTone.js';
import { ONSET, onsetsOf } from '#utils/audioDecayMotif.js';
import { STRUM_ENV, STRUM_NOTES, STRUM_PEAK, STRUM_SPREAD } from '#utils/audioStrum.js';
import { GESTURE, GLIDE_PEAK, GRACE, GRACE_PEAK, TRANSMUTE_BAND } from '#utils/audioTransmuteNotes.js'; // prettier-ignore
import { endOf, layOnsets, planNote, timbreOfZ, transmuteNote } from '#utils/audioTransmuteNotes.js'; // prettier-ignore

export * from '#utils/audioTransmuteNotes.js';

/**
 * @typedef {import('#utils/audioTransmuteNotes.js').PlanNote} PlanNote
 * @typedef {{ id: number, z0: number, n0: number, z1: number, n1: number,
 *   pos?: number[] | null, decays?: readonly { mode: number }[] }} Gesture
 * @typedef {{ at: number, from: number, to: number, timbres: string[], attack: number,
 *   level: number, hold: number, glide: number, lp: readonly number[],
 *   tail: { midi: number, dur: number, level: number } }} PlanGlide
 * @typedef {{ id: number, pos: number[] | null, kind: 'glide' | 'grace' | 'strikes' | 'motif',
 *   ending: 'lift' | 'settle' | null, from: number, to: number, timbre: string, peak: number,
 *   rank: number, onsets: string[], notes: PlanNote[], glide: PlanGlide | null,
 *   end: number }} Plan
 */

/**
 * The plan of one atom's gesture, or null when nothing sounds (no change and
 * no decay, or a Z outside 1–118). `rank` is 2 for a Z change, 1 for an
 * N-only change and 0 for a motif or an IT alone.
 * @param {Gesture} g @param {unknown} [scale] @param {unknown} [key] @returns {Plan | null}
 */
export function gesturePlan(g, scale, key) {
  const [from, to] = [transmuteNote(g.z0, g.n0, scale, key), transmuteNote(g.z1, g.n1, scale, key)];
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const onsets = onsetsOf(g.decays ?? []);
  const [dz, dn, t0, t1] = [g.z1 - g.z0, g.n1 - g.n0, timbreOfZ(g.z0), timbreOfZ(g.z1)];
  const base = { id: g.id, pos: g.pos ?? null, from, to, onsets, rank: dz ? 2 : dn ? 1 : 0 };
  /** @type {PlanNote[]} */
  const notes = [];
  /** @param {Plan['kind']} kind @param {string} timbre @param {number} peak @returns {Plan} */
  const plan = (kind, timbre, peak, glide = null, ending = null, end = endOf(notes)) => ({
    ...base,
    kind,
    ending,
    timbre,
    peak,
    notes,
    glide,
    end,
  });
  if (dz) {
    const lay = layOnsets(onsets, from, t0, GLIDE_PEAK, scale, key);
    const e = dz > 0 ? GESTURE.lift : GESTURE.settle;
    const [hold, glide] = [Math.max(GESTURE.hold, lay.attack), Math.abs(dz) >= 2 ? GESTURE.glide2 : GESTURE.glide1]; // prettier-ignore
    const tail = { midi: stepDegrees(to, e.degrees, scale, key), dur: e.dur, level: e.level };
    const { at, attack, level } = lay;
    const body = { at, from, to, timbres: [t0, t1], attack, level, hold, glide, lp: e.lp, tail };
    notes.push(...lay.notes);
    return plan('glide', t1, GLIDE_PEAK, body, dz > 0 ? 'lift' : 'settle', endOf(notes, at + hold + glide + e.dur)); // prettier-ignore
  }
  if (dn) {
    const graces = Math.max(1, onsets.filter((o) => o === 'grace').length);
    const grace = stepDegrees(to, dn > 0 ? 1 : -1, scale, key);
    for (let k = 0; k < graces; k++)
      notes.push(planNote(k * ONSET.grace.span, grace, GRACE.attack, ONSET.grace.dur, 1, t1));
    notes.push(planNote(graces * ONSET.grace.span, to, GRACE.attack, GRACE.note, 1, t1));
    return plan('grace', t1, GRACE_PEAK);
  }
  if (onsets.includes('strike')) {
    const s = ONSET.strike;
    for (let k = 0; k < s.count; k++) notes.push(planNote(k * s.gap, from, GRACE.attack, s.dur, 1, t0)); // prettier-ignore
    return plan('strikes', t0, GRACE_PEAK);
  }
  if (!onsets.length) return null;
  const lay = layOnsets(onsets, from, t0, GLIDE_PEAK, scale, key);
  const dur = Math.max(2 * lay.attack, GRACE.note);
  notes.push(...lay.notes, planNote(lay.at, from, lay.attack, dur, lay.level, t0));
  return plan('motif', t0, GLIDE_PEAK);
}

/**
 * The one strum of the gestures beyond the cap (Req 39.5; the
 * `audioStrumVoice.js` record): their new notes, the most frequent first,
 * at most STRUM_NOTES.max, filled with octaves in the band to
 * STRUM_NOTES.min; rolled up unless Settles are the majority.
 * @param {readonly Plan[]} plans
 */
export function strumPlan(plans) {
  /** @type {Map<number, { midi: number, timbre: string, count: number }>} */
  const by = new Map();
  for (const p of plans) {
    if (!by.has(p.to)) by.set(p.to, { midi: p.to, timbre: p.timbre, count: 0 });
    /** @type {{ count: number }} */ (by.get(p.to)).count++;
  }
  const base = [...by.values()].sort((a, b) => b.count - a.count || a.midi - b.midi);
  const notes = base.slice(0, STRUM_NOTES.max);
  for (const o of [12, -12, 24, -24])
    for (const b of base.slice(0, STRUM_NOTES.max)) {
      const midi = b.midi + o;
      const fits = midi >= TRANSMUTE_BAND.lo && midi <= TRANSMUTE_BAND.hi;
      if (notes.length < STRUM_NOTES.min && fits && !notes.some((x) => x.midi === midi))
        notes.push({ ...b, midi });
    }
  notes.sort((a, b) => a.midi - b.midi);
  if (plans.filter((p) => p.ending === 'settle').length * 2 > plans.length) notes.reverse();
  const gap = notes.length > 1 ? STRUM_SPREAD / (notes.length - 1) : 0;
  const rolled = notes.map((n, k) => ({ ...{ midi: n.midi, freq: noteToFreq(n.midi) }, timbre: n.timbre, at: k * gap })); // prettier-ignore
  const end = (rolled.length - 1) * gap + envelopeLength(STRUM_ENV);
  return { kind: 'strum', peak: STRUM_PEAK, noteEnv: STRUM_ENV, notes: rolled, count: plans.length, end }; // prettier-ignore
}
