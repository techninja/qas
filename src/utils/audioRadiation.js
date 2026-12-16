/**
 * The Radiation_Channel's delivery reader (subatomic-expansion task 13.10;
 * Req 36.2, 36.4, 36.7, 36.8; design Component 21, D22): one Radiation_Voice
 * on the `radiation` Mixer_Channel per Particle_Birth of a Radiation_Delivery
 * (`births`, stride BIRTH_STRIDE, task 13.1), in birth order.
 *
 * - The voice (`audioRadiationVoice.js`): the kind's Radiation_Timbre at the
 *   Energy_Pitch_Map's pitch of its birth energy, on the current
 *   Consonance_Scale and key (`consonance()`, the Snapshot reader's).
 * - A positron's annihilation: two photon births of m_e c² (within
 *   ANNIHILATION_TOL_KEV) with consecutive ids at one point are one
 *   Bell_Pair in place of two pings. Each bell leans its pan by BELL_LEAN
 *   toward its photon's screen x direction, read from the delivery's
 *   `PR_ANNIHILATION` Photon_Ray that starts at that point (the photons walk
 *   in the frame they are born, so their rays come with their births).
 * - Placement: every candidate is placed at its birth point in the drawn
 *   view through `audioPan.js` (`placeEvents`), as the event voices are: one
 *   outside the locality region is muted, the rest are panned and their
 *   peaks scaled by the focus and slab gain. Births belong to no atom, so
 *   the Selection never boosts them.
 * - The voices start straight into the channel gain, outside the engine's
 *   Voice_Budget and the Geiger_Channel's budget, so a burst never takes a
 *   bond note's voice or a Geiger tick, and they add nothing to the events
 *   submix's √N count. The Geiger_Channel is untouched (Req 36.8).
 *
 * Seams for later tasks: `admit(candidate, spot, now)` is the
 * Radiation_Budget (task 13.12 replaces the default, which admits every
 * candidate, with the priority, stealing, dropping and the
 * Radiation_Texture); `reset()` is where that state is forgotten; the
 * delivery's Decay_Events are left to the decay motifs of task 13.13. Nothing
 * plays while the engine is off, and nothing here sends a Command.
 * @module utils/audioRadiation
 */
import { BIRTH_F, BIRTH_STRIDE, RAY_F, RAY_FLAG, RAY_STRIDE } from '#sim/simProtocolTracks.js';
import { PARTICLE_KINDS } from '#sim/simProtocolLayout.js';
import { ME_C2_KEV } from '#utils/audioRadiationMap.js';
import { PAN_SPREAD, placeEvents, spotStart, spotTone } from '#utils/audioPan.js';
import {
  bellTone,
  radiationTone,
  startBellPair,
  startRadiation,
} from '#utils/audioRadiationVoice.js';

/** The Radiation_Channel's Mixer_Channel name (`audioChannels.js`). */
export const RADIATION_CHANNEL = 'radiation';
/** How near m_e c² (keV) a photon's birth energy is to be an annihilation photon. */
export const ANNIHILATION_TOL_KEV = 1e-6;
/** How far (pm) a ray's start may be from a birth point and still be its photon's. */
export const RAY_TOL_PM = 1e-6;
/** A Bell_Pair bell's pan lean toward its photon's screen x direction (of the full ±1 range). */
export const BELL_LEAN = 0.35;

/**
 * One sound to make: a birth (`kind` a `PARTICLE_KINDS` name) or a Bell_Pair
 * (`kind` 'bell', `id` its first photon's, `dirs` its photons' unit
 * directions, null where no ray was found). `ids` is the atoms it belongs to
 * (none), for `placeEvents`.
 * @typedef {{ kind: string, id: number, ke: number, x: number, y: number, z: number,
 *   ids: number[], dirs?: (number[] | null)[] }} Candidate
 */

/** Whether birth `o` of `b` is an annihilation photon. @param {ArrayLike<number>} b @param {number} o */
const annihilation = (b, o) =>
  b[o + BIRTH_F.KIND] === 0 && Math.abs(b[o + BIRTH_F.KE] - ME_C2_KEV) <= ANNIHILATION_TOL_KEV;

/**
 * The unit directions of the first two annihilation Photon_Rays of `d` that
 * start at (x, y, z), in ray order (the photons' spawn order).
 * @param {any} d @param {number} x @param {number} y @param {number} z
 */
function rayDirs(d, x, y, z) {
  const [R, n] = [d?.photonRays, d?.photonRays ? (d.nPhotonRays ?? 0) : 0];
  /** @type {(number[] | null)[]} */
  const out = [];
  for (let k = 0; k < n && out.length < 2; k++) {
    const o = k * RAY_STRIDE;
    if (!(R[o + RAY_F.FLAGS] & RAY_FLAG.ANNIHILATION)) continue;
    if (Math.hypot(R[o] - x, R[o + 1] - y, R[o + 2] - z) > RAY_TOL_PM) continue;
    const v = [0, 1, 2].map((a) => R[o + RAY_F.X1 + a] - R[o + a]);
    const len = Math.hypot(...v);
    out.push(len > 0 ? v.map((c) => c / len) : null);
  }
  return out;
}

/**
 * The candidates of one Radiation_Delivery: one per Particle_Birth in order,
 * with each annihilation photon pair joined into one Bell_Pair. A birth of
 * an unknown kind code is skipped.
 * @param {{ births?: ArrayLike<number> | null, nBirths?: number,
 *   photonRays?: ArrayLike<number> | null, nPhotonRays?: number } | null | undefined} d
 * @returns {Candidate[]}
 */
export function radiationCandidates(d) {
  const b = d?.births;
  const n = b ? Math.min(d.nBirths ?? 0, Math.floor(b.length / BIRTH_STRIDE)) : 0;
  /** @type {Candidate[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    const o = i * BIRTH_STRIDE;
    const [id, ke, x, y, z] = [b[o], b[o + BIRTH_F.KE], b[o + 3], b[o + 4], b[o + 5]];
    const kind = PARTICLE_KINDS[b[o + BIRTH_F.KIND]];
    if (!kind) continue;
    const q = o + BIRTH_STRIDE;
    const pair = i + 1 < n && annihilation(b, o) && annihilation(b, q) && b[q] === id + 1;
    if (pair && b[q + 3] === x && b[q + 4] === y && b[q + 5] === z) {
      out.push({ kind: 'bell', id, ke, x, y, z, ids: [], dirs: rayDirs(d, x, y, z) });
      i++;
    } else out.push({ kind, id, ke, x, y, z, ids: [] });
  }
  return out;
}

/**
 * A Bell_Pair's two pans: its birth point's, each leaned BELL_LEAN toward
 * its photon's screen x (the view maps world x to screen x), clamped to
 * ±PAN_SPREAD; null outside a drawn view (centred, as every voice is).
 * @param {Candidate} c @param {import('#utils/audioPan.js').Spot | undefined} spot
 */
export function bellPans(c, spot) {
  if (!spot?.placed) return null;
  const lean = (/** @type {number} */ k) => BELL_LEAN * (c.dirs?.[k]?.[0] ?? 0);
  return [0, 1].map((k) => Math.min(PAN_SPREAD, Math.max(-PAN_SPREAD, spot.pan + lean(k))));
}

/**
 * The Radiation_Voices over `engine`. `view` and `selection` are the drawn
 * view and the Selection (`audioPan.js`), `consonance` the Snapshot reader
 * (its `scale` and `key`), and `admit` the Radiation_Budget's admission.
 * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
 * @param {{ view?: () => import('#utils/audioPan.js').PanView | null | undefined,
 *   selection?: () => ReadonlySet<number> | undefined,
 *   consonance?: () => { scale?: unknown, key?: unknown } | null | undefined,
 *   admit?: (c: Candidate, spot: import('#utils/audioPan.js').Spot | undefined, now: number) => boolean }} [opts]
 */
export function createRadiationAudio(engine, opts = {}) {
  const { view = () => null, selection = () => undefined, consonance = () => null } = opts;
  const { admit = () => true } = opts;
  const stats = { births: 0, voices: 0, bells: 0, muted: 0, dropped: 0 };
  const live = () => (engine.enabled && engine.bus ? engine.context : null);

  /** @param {BaseAudioContext} ctx @param {Candidate} c @param {any} spot @param {number} now */
  function play(ctx, c, spot, now) {
    const { scale, key } = consonance() ?? {};
    const dest = engine.bus.input(RADIATION_CHANNEL, 'events');
    if (c.kind === 'bell')
      return startBellPair(ctx, dest, spotTone(bellTone(scale, key), spot), now, bellPans(c, spot));
    const tone = radiationTone(c.kind, c.ke, scale, key);
    return tone && spotStart(startRadiation, spot)(ctx, dest, spotTone(tone, spot), now);
  }

  return {
    /** Births read, single voices and Bell_Pairs started, muted (outside the view), dropped. */
    stats: () => ({ ...stats }),
    /**
     * Sound one Radiation_Delivery at audio time `at` (default now): the
     * voices started, or null while the engine is off.
     * @param {Parameters<typeof radiationCandidates>[0]} d @param {number} [at]
     */
    deliver(d, at) {
      const ctx = live();
      if (!ctx) return null;
      const now = at ?? ctx.currentTime;
      const list = radiationCandidates(d);
      const { audible, spots, muted } = placeEvents(list, view(), selection());
      stats.births += list.reduce((s, c) => s + (c.kind === 'bell' ? 2 : 1), 0);
      stats.muted += muted;
      const played = [];
      for (const c of audible) {
        const spot = spots.get(c);
        if (!admit(c, spot, now)) {
          stats.dropped++;
          continue;
        }
        const voice = play(ctx, c, spot, now);
        if (!voice) continue;
        stats[c.kind === 'bell' ? 'bells' : 'voices']++;
        played.push({ candidate: c, spot, voice });
      }
      return played;
    },
    /** Forget the delivery state (audio off); the reader keeps none until task 13.12. */
    reset() {},
  };
}
