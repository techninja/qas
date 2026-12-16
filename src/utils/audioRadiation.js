/**
 * The Radiation_Channel's delivery reader (subatomic-expansion tasks 13.10,
 * 13.12; Req 36.2, 36.4, 36.7, 36.8, 37.1–37.4; design Component 21, D22):
 * the Particle_Births of each Radiation_Delivery (`audioRadiationCandidates.js`)
 * as Radiation_Voices and Radiation_Textures on the `radiation` Mixer_Channel.
 *
 * - Placement: each candidate is placed at its birth point in the drawn view
 *   (`placeEvents`), as the event voices are: one outside the locality region
 *   is muted, the rest are panned and scaled by the focus and slab gain.
 *   Births belong to no atom, so the Selection never boosts them.
 * - The texture (`audioRadiationModes.js`): each kind's audible births feed
 *   its rate average and pitch window. A kind in texture mode starts no
 *   single voice; its births feed one Radiation_Texture
 *   (`audioRadiationTextureVoice.js`), released when the kind leaves.
 * - The Radiation_Budget (`audioRadiationBudget.js`, RAD_VOICES = 6): single
 *   voices, Bell_Pairs and textures compete by priority, log₁₀(E / 1 keV)/5
 *   plus the proximity (a texture takes its kind's best of the delivery).
 *   The top six sound; a lower candidate is dropped and a lower sounding
 *   voice is stolen (faded over STEAL_FADE).
 * - The voice (`audioRadiationVoice.js`): the kind's Radiation_Timbre at the
 *   Energy_Pitch_Map's pitch on the Snapshot reader's Consonance_Scale and key.
 * - Every voice starts straight into the channel gain, outside the engine's
 *   Voice_Budget and the Geiger_Channel's budget, and adds nothing to the
 *   events submix's √N count. The Geiger_Channel is untouched (Req 36.8).
 *
 * Nothing plays while the engine is off, and nothing here sends a Command.
 * The delivery's Decay_Events are left to the decay motifs of task 13.13.
 * @module utils/audioRadiation
 */
import { bellPans, radiationCandidates } from '#utils/audioRadiationCandidates.js';
import { placeEvents, spotStart, spotTone } from '#utils/audioPan.js';
import { bellTone, radiationTone, startBellPair } from '#utils/audioRadiationVoice.js';
import { startRadiation } from '#utils/audioRadiationVoice.js';
import { RAD_VOICES, createVoiceBudget } from '#utils/audioRadiationBudget.js';
import { birthsOf, createRadiationModes, groupBirths } from '#utils/audioRadiationModes.js';
import { startTexture } from '#utils/audioRadiationTextureVoice.js';

export * from '#utils/audioRadiationCandidates.js';

/** The Radiation_Channel's Mixer_Channel name (`audioChannels.js`). */
export const RADIATION_CHANNEL = 'radiation';

/**
 * The Radiation_Voices and Radiation_Textures over `engine`. `view` and
 * `selection` are the drawn view and the Selection (`audioPan.js`), and
 * `consonance` the Snapshot reader (its `scale` and `key`).
 * @param {ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>} engine
 * @param {{ view?: () => import('#utils/audioPan.js').PanView | null | undefined,
 *   selection?: () => ReadonlySet<number> | undefined,
 *   consonance?: () => { scale?: unknown, key?: unknown } | null | undefined }} [opts]
 */
export function createRadiationAudio(engine, opts = {}) {
  const { view = () => null, selection = () => undefined, consonance = () => null } = opts;
  /** @type {ReturnType<typeof createVoiceBudget<any>>} */
  const budget = createVoiceBudget(RAD_VOICES);
  const modes = createRadiationModes(() => engine.context?.currentTime ?? 0);
  const stats = {
    ...{ births: 0, voices: 0, bells: 0, textures: 0, absorbed: 0 },
    ...{ muted: 0, dropped: 0, stolen: 0, most: 0 },
  };
  const live = () => (engine.enabled && engine.bus ? engine.context : null);
  const dest = () => engine.bus.input(RADIATION_CHANNEL, 'events');

  /**
   * Start the admitted candidate `a` at `now`.
   * @param {BaseAudioContext} ctx @param {any} a @param {number} now @param {any} sk
   */
  function start(ctx, { candidate: c, spot, texture }, now, { scale, key }) {
    if (texture) return startTexture(ctx, dest(), texture, now, spot.placed);
    if (c.kind === 'bell') {
      const bell = spotTone(bellTone(scale, key), spot);
      return startBellPair(ctx, dest(), bell, now, bellPans(c, spot));
    }
    const tone = radiationTone(c.kind, c.ke, scale, key);
    return tone && spotStart(startRadiation, spot)(ctx, dest(), spotTone(tone, spot), now);
  }

  return {
    /**
     * The counters: births read; single voices, Bell_Pairs and textures
     * started; births absorbed into textures; candidates muted, dropped and
     * stolen; and the most voices sounding at once.
     */
    stats: () => ({ ...stats }),
    /** What sounds now: the voices counted, the kinds with a texture, and each kind's rate. */
    state() {
      const now = engine.context?.currentTime ?? 0;
      return { sounding: budget.count(now), textures: modes.kinds(), rate: modes.rates() };
    },
    /**
     * Sound one Radiation_Delivery at audio time `at` (default now): the
     * voices and textures started (`{ candidate, spot, voice }`), or null
     * while the engine is off.
     * @param {Parameters<typeof radiationCandidates>[0]} d @param {number} [at]
     */
    deliver(d, at) {
      const ctx = live();
      if (!ctx) return null;
      const now = at ?? ctx.currentTime;
      const sk = consonance() ?? {};
      const list = radiationCandidates(d);
      const { audible, spots, muted } = placeEvents(list, view(), selection());
      stats.births += list.reduce((s, c) => s + birthsOf(c).list.length, 0);
      stats.muted += muted;
      const spotOf = (/** @type {any} */ c) => spots.get(c);
      const groups = groupBirths(audible, spotOf, sk.scale, sk.key);
      modes.observe(now, groups);
      const wanted = modes.candidates(audible, groups, spotOf);
      stats.absorbed += wanted.absorbed;
      const { admitted, dropped, stolen } = budget.choose(wanted.list, now);
      for (const s of stolen) {
        if (s.texture) modes.close(s.texture, now, 'fade');
        else s.handle?.fade(now);
      }
      stats.dropped += dropped.length;
      stats.stolen += stolen.length;
      const played = [];
      for (const a of admitted) {
        const voice = start(ctx, a, now, sk);
        if (!voice) continue;
        const { priority, id, texture } = a;
        const end = texture ? Infinity : voice.end;
        const slot = budget.hold({ priority, id, end, handle: voice, texture });
        if (texture) modes.add(texture, voice, slot, a.spot);
        stats[texture ? 'textures' : a.candidate.kind === 'bell' ? 'bells' : 'voices']++;
        played.push({ candidate: a.candidate, spot: a.spot, voice });
      }
      modes.update(now, sk);
      stats.most = Math.max(stats.most, budget.count(now));
      return played;
    },
    /** Forget the delivery state (audio off, a load, a reset): fade every voice and texture, and forget the rates. */
    reset() {
      const now = engine.context?.currentTime ?? 0;
      modes.reset(now);
      for (const s of budget.clear()) if (!s.texture) s.handle?.fade(now);
    },
  };
}
