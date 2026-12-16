/**
 * The transmutation audio over the engine (subatomic-expansion task 13.13;
 * Req 37.7, 37.8, 38.1, 38.4, 38.5, 39.5, 39.6; design Components 21, 22,
 * D23): the Decay_Motifs, Transmutation_Glides and Isotope_Grace_Notes of
 * the Radiation_Deliveries and mirrored Snapshots (`audioTransmutePair.js`)
 * on the `radiation` Mixer_Channel.
 *
 * - Placement: each gesture sounds at its atom's position in the newest
 *   Snapshot, through `placeEvents` with the atom's id, so it is panned and
 *   scaled by the focus and slab gain, boosted for the Selection, and muted
 *   outside the locality region. An atom of unknown position plays centred.
 * - The budget: TRANSMUTE_VOICES = 4 gestures at once, a motif and its glide
 *   being one (`createVoiceBudget`, apart from the Radiation_Budget, the
 *   engine's Voice_Budget and the Geiger_Channel's). A Z change ranks before
 *   an N-only change, which ranks before a motif or an IT alone (2, 1, 0),
 *   then the nearer the focus (the Spot's proximity), then the lower id.
 * - The strum (Req 39.5): when the gestures sounding and arriving exceed
 *   four, the top three sound and every other arriving gesture joins one
 *   strum of their new notes (`strumPlan`) at their mean Spot, which takes
 *   the fourth voice and steals any lower one. For STRUM_WINDOW after, every
 *   arriving gesture joins that strum (it is absorbed, counted in `strummed`).
 *
 * Times are audio time (`at`, default now), so deliveries and Snapshots
 * scheduled ahead render offline. Nothing plays while the engine is off,
 * and nothing here sends a Command.
 * @module utils/audioTransmuteAudio
 */
import { gesturePlan, strumPlan } from '#utils/audioTransmute.js';
import { createTransmutePairing } from '#utils/audioTransmutePair.js';
import { CENTRE, placeEvents, spotOf, spotStart, spotTone } from '#utils/audioPan.js';
import { beyondCap, createVoiceBudget } from '#utils/audioRadiationBudget.js';
import { startGesture } from '#utils/audioTransmuteVoice.js';
import { RADIATION_CHANNEL } from '#utils/audioRadiation.js';

/** Transmutation voices (gestures and the strum) at once, at most (Req 38.5, 39.5). */
export const TRANSMUTE_VOICES = 4;
/** Seconds after a strum starts during which every arriving gesture joins it. */
export const STRUM_WINDOW = 0.3;

/**
 * The transmutation sounds over `engine`, with the drawn view, the Selection
 * and the Consonance_Scale's holder (`audioPan.js`, the Snapshot reader).
 * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
 * @param {{ view?: () => import('#utils/audioPan.js').PanView | null | undefined,
 *   selection?: () => ReadonlySet<number> | undefined,
 *   consonance?: () => { scale?: unknown, key?: unknown } | null | undefined }} [opts]
 */
export function createTransmuteAudio(engine, opts = {}) {
  const { view = () => null, selection = () => undefined, consonance = () => null } = opts;
  /** @type {ReturnType<typeof createVoiceBudget<any>>} */
  const budget = createVoiceBudget(TRANSMUTE_VOICES);
  const pairing = createTransmutePairing();
  let strumUntil = -Infinity;
  /** @type {Record<string, number>} */
  const stats = {
    ...{ gestures: 0, glides: 0, lifts: 0, settles: 0, graces: 0, strikes: 0, motifs: 0 },
    ...{ withMotif: 0, strums: 0, strummed: 0, muted: 0, stolen: 0, most: 0 },
  };
  /** @type {{ id: number, kind: string, ending: string | null, from: number, to: number, onsets: string[] } | null} */
  let last = null;
  /** The counter of each plan kind and ending. @type {Record<string, string>} */
  const KEY = { glide: 'glides', grace: 'graces', strikes: 'strikes', motif: 'motifs', lift: 'lifts', settle: 'settles' }; // prettier-ignore
  const live = () => (engine.enabled && engine.bus ? engine.context : null);
  const dest = () => engine.bus.input(RADIATION_CHANNEL, 'events');

  /** Sound the gestures `ready` at `now`. @param {BaseAudioContext} ctx @param {any[]} ready @param {number} now */
  function play(ctx, ready, now) {
    const sk = consonance() ?? {};
    const plans = ready.map((g) => gesturePlan(g, sk.scale, sk.key)).filter((p) => !!p);
    const events = plans.map((plan) => ({ plan, ids: [plan.id], x: plan.pos?.[0], y: plan.pos?.[1], z: plan.pos?.[2] })); // prettier-ignore
    const { spots, muted } = placeEvents(events.filter((e) => e.plan.pos), view(), selection()); // prettier-ignore
    stats.muted += muted;
    const cands = events
      .filter((e) => !e.plan.pos || spots.has(e))
      .map((e) => ({ plan: e.plan, spot: spots.get(e) ?? CENTRE }))
      .map((c) => ({ ...c, priority: c.plan.rank + c.spot.proximity, id: c.plan.id }));
    if (!cands.length || now < strumUntil) {
      stats.strummed += cands.length;
      return [];
    }
    const { singles, joiners } = beyondCap(budget.sounding(now), cands, budget.cap);
    const strum = joiners.length ? { priority: Infinity, id: -1 } : null;
    const { admitted, stolen } = budget.choose(strum ? [...singles, strum] : singles, now);
    for (const s of stolen) s.handle?.fade(now);
    stats.stolen += stolen.length;
    /** The strum's plan and Spot: the joiners' new notes, at the centroid of their Spots. */
    const roll = () => {
      const bin = /** @type {any} */ ({ kind: 'strum', bin: { events: joiners } });
      const at = /** @type {any} */ (new Map(joiners.map((j) => [j, j.spot])));
      return [strumPlan(joiners.map((j) => j.plan)), spotOf(bin, at)];
    };
    const played = [];
    for (const a of admitted) {
      const [plan, spot] = a === strum ? roll() : [a.plan, a.spot];
      const voice = spotStart(startGesture, spot)(ctx, dest(), spotTone(plan, spot), now);
      budget.hold({ priority: a.priority, id: a.id, end: voice.end, handle: voice });
      if (a === strum) {
        stats.strums++;
        stats.strummed += joiners.length;
        strumUntil = now + STRUM_WINDOW;
      } else {
        stats.gestures++;
        stats[KEY[plan.kind]]++;
        if (plan.ending) stats[KEY[plan.ending]]++;
        if (plan.onsets.length) stats.withMotif++;
        const { id, kind, ending, from, to, onsets } = plan;
        last = { id, kind, ending, from, to, onsets };
      }
      played.push({ plan, spot, voice });
    }
    stats.most = Math.max(stats.most, budget.count(now));
    return played;
  }
  /** Sound what `step` returns at `at` (default now); null while off. @param {(now: number) => any[]} step @param {number} [at] */
  function run(step, at) {
    const ctx = live();
    if (!ctx) return null;
    const now = at ?? ctx.currentTime;
    return play(ctx, step(now), now);
  }

  return {
    /** Read a delivery's Decay_Events (`silent`: the first after an enable). @param {any} d @param {number} [at] @param {boolean} [silent] */
    deliver: (d, at, silent) => run((now) => pairing.deliver(d, now, silent), at),
    /** Read a mirrored Snapshot's compositions. @param {any} snap @param {number} [at] */
    snapshot: (snap, at) => run((now) => pairing.snapshot(snap, now), at),
    /** Sound what waited too long (the page's timer). @param {number} [at] */
    flush: (at) => run((now) => pairing.flush(now), at),
    /** Whether a change or a decay waits for its partner. */
    pending: () => pairing.pending(),
    /**
     * The counters: gestures, by kind (glide, grace, strikes, motif), by
     * ending (lift, settle) and with a Decay_Motif onset; strums and the
     * gestures they took; muted, stolen, and the most voices at once.
     */
    stats: () => ({ ...stats }),
    /** What sounds now: the voices counted, whether a strum window is open, and the last gesture. */
    state() {
      const now = engine.context?.currentTime ?? 0;
      return { sounding: budget.count(now), strum: now < strumUntil, last };
    },
    /** Forget everything (audio off, a load, a reset) and fade what sounds. */
    reset() {
      const now = engine.context?.currentTime ?? 0;
      pairing.reset();
      strumUntil = -Infinity;
      for (const s of budget.clear()) s.handle?.fade(now);
    },
  };
}
