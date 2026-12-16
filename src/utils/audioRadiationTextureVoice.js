/**
 * The Radiation_Texture voice (subatomic-expansion task 13.12; Req 37.2,
 * 37.3; design Component 21): one voice for a kind in texture mode, which
 * the Radiation_Budget counts as one of its six.
 *
 *   strikes ─▶ level gain ─▶ panner ─▶ the radiation channel
 *
 * - The strikes: each partial (`audioRadiationTexture.js` `partials`) is
 *   re-struck at min(rate, 16) per s in the kind's Radiation_Timbre
 *   (`startRadiation`: a bow for α, a chirp for e±, a ping for γ, the soft
 *   sine for n, the pluck for p), at the timbre's peak × √share. They fall
 *   on a grid of the audio clock: partial j of P at (k + j/P)/s for whole k,
 *   so the partials interleave, and two renders of the same deliveries
 *   strike at the same times.
 * - Each `update` (one delivery) schedules the strikes up to TEXTURE_STALE
 *   (0.4 s) ahead, glides the level gain to the level law × the births' mean
 *   focus gain and the panner to their mean pan over TEXTURE_GLIDE, holds
 *   them until TEXTURE_STALE after the delivery, and then releases over
 *   TEXTURE_RELEASE (0.3 s). So with no delivery for 0.4 s, as while paused,
 *   the texture fades by itself, in audio time; the strikes stop at the
 *   release and their tails fade under it.
 * - `release(now)` (the kind left texture mode) fades the level over
 *   TEXTURE_RELEASE and cancels the strikes due after it. `fade(now)` (a
 *   steal or a reset) does the same over STEAL_FADE.
 * @module utils/audioRadiationTextureVoice
 */
import { radiationTone, startRadiation } from '#utils/audioRadiationVoice.js';
import { strikeRate, textureGain } from '#utils/audioRadiationTexture.js';
import { holdAt, STEAL_FADE } from '#utils/audioTone.js';

/** No delivery for this long (s) and the texture releases. */
export const TEXTURE_STALE = 0.4;
/** The texture's release (s). */
export const TEXTURE_RELEASE = 0.3;
/** The level and pan glide (s) at each delivery. */
export const TEXTURE_GLIDE = 0.05;
/** Grid slack (s) against rounding. */
const EPS = 1e-9;

/**
 * Start kind `kind`'s Radiation_Texture into `dest` at `t0`, silent until
 * its first `update`. A texture `placed` in a drawn view plays through a
 * StereoPannerNode, as a placed single voice does; one with no view plays
 * unpanned, as a single voice then does.
 * @param {BaseAudioContext} ctx @param {AudioNode} dest @param {string} kind @param {number} t0
 * @param {boolean} [placed]
 */
export function startTexture(ctx, dest, kind, t0, placed = true) {
  const amp = ctx.createGain();
  amp.gain.value = 0;
  amp.gain.setValueAtTime(0, t0);
  const pans = placed && typeof ctx.createStereoPanner === 'function';
  const panner = pans ? ctx.createStereoPanner() : null;
  amp.connect(panner ?? dest);
  panner?.connect(dest);
  /** @type {{ t: number, voice: ReturnType<typeof startRadiation> }[]} the strikes due or sounding */
  let strikes = [];
  let [until, last, end, open] = [t0, -Infinity, t0, true];

  /** Glide `param` to `v` from `now`. @param {AudioParam} param @param {number} v @param {number} now */
  function glide(param, v, now) {
    holdAt(param, now);
    param.linearRampToValueAtTime(v, now + TEXTURE_GLIDE);
  }
  /** Release over `over` s from `now`, cancelling the strikes due after. @param {number} now @param {number} over */
  function release(now, over) {
    if (!open) return;
    open = false;
    if (end <= now) return;
    end = Math.min(end, now + over);
    holdAt(amp.gain, now);
    amp.gain.linearRampToValueAtTime(0, end);
    strikes = strikes.filter((s) => s.t < end || (s.voice.fade(now), false));
  }

  return {
    kind,
    amp,
    panner,
    /** Its end (audio time) as scheduled: the stale release's, or the release's. */
    get end() {
      return end;
    },
    /** False once released or faded. */
    get open() {
      return open;
    },
    /** The strikes due or sounding (their start times). */
    strikes: () => strikes.map((s) => s.t),
    /**
     * One delivery at `now`: the level, the pan, the stale release and the
     * strikes up to TEXTURE_STALE ahead.
     * @param {number} now
     * @param {{ partials: readonly import('#utils/audioRadiationTexture.js').Partial[], rate: number,
     *   gain: number, pan: number, scale?: unknown, key?: unknown }} s
     */
    update(now, { partials, rate, gain, pan, scale, key }) {
      if (!open) return;
      strikes = strikes.filter((s) => s.voice.end > now);
      const level = textureGain(rate) * Math.max(0, gain || 0);
      glide(amp.gain, level, now);
      amp.gain.setValueAtTime(level, now + TEXTURE_STALE);
      end = now + TEXTURE_STALE + TEXTURE_RELEASE;
      amp.gain.linearRampToValueAtTime(0, end);
      if (panner) glide(panner.pan, Math.min(1, Math.max(-1, pan || 0)), now);
      const [P, to] = [partials.length, now + TEXTURE_STALE];
      const step = 1 / (strikeRate(rate) * Math.max(1, P));
      for (let m = Math.ceil(Math.max(until, now) / step - EPS); P && m * step < to; m++) {
        const [t, p] = [m * step, partials[m % P]];
        const tone = t > last + EPS ? radiationTone(kind, p.keV, scale, key) : null;
        if (!tone) continue;
        const voice = startRadiation(ctx, amp, { ...tone, peak: tone.peak * p.weight }, t);
        strikes.push({ t, voice });
        last = t;
      }
      until = Math.max(until, to);
    },
    /** The kind left texture mode: release over TEXTURE_RELEASE. @param {number} now */
    release: (now) => release(now, TEXTURE_RELEASE),
    /** A steal or a reset: release over STEAL_FADE. @param {number} now */
    fade: (now) => release(now, STEAL_FADE),
    /** Let the nodes go (once past `end`). */
    dispose() {
      amp.disconnect();
      panner?.disconnect();
    },
  };
}
