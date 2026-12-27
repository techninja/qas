/**
 * The strum's Web Audio voice (design §26, Req 33.8; the record comes from
 * `audioStrum.js` `strumTone`): one envelope gain per note over a sustained
 * Element_Note source in the note's block timbre (`audioTimbre.js`), each
 * note starting at its roll offset. Oscillators only: a strum builds no
 * noise buffer and no buffer source (Req 33.2).
 *
 * It keeps the `startTone` contract (`{ end, fade(now) }`), so the
 * Voice_Budget holds, steals and fades a strum as one voice; `src.onended`
 * fires once every note has ended, which the stereo panner
 * (`audioPanNode.js` `pannedStart`) hooks to disconnect itself.
 * @module utils/audioStrumVoice
 */
import { startTimbre } from '#utils/audioTimbre.js';
import { holdAt, makeAdsr, scheduleEnvelope, MIN_RELEASE, STEAL_FADE } from '#utils/audioTone.js';

/** @param {unknown} v @param {number} lo @param {number} hi @param {number} d */
const clamp = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, +v)) : d);

/**
 * Start strum `strum` into `dest` at `t0`: each note at `t0 + note.at` with
 * the strum's `noteEnv` and an equal share of its `peak`.
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} dest
 * @param {{ peak: number, noteEnv?: Partial<import('#utils/audioTone.js').Adsr>,
 *   notes?: readonly { freq: number, timbre?: string, at?: number }[] }} strum
 * @param {number} [t0]
 */
export function startStrum(ctx, dest, strum, t0 = ctx.currentTime) {
  const env = makeAdsr(strum.noteEnv);
  const list = strum.notes ?? [];
  const each = clamp(strum.peak, 0, 1, 0) / Math.max(1, list.length);
  /** Fires once every note has ended. @type {{ onended: ((ev?: Event) => void) | null }} */
  const src = { onended: null };
  let left = list.length;
  const notes = list.map((note) => {
    const at = t0 + clamp(note.at, 0, 1, 0);
    const amp = ctx.createGain();
    amp.gain.value = 0;
    const end = scheduleEnvelope(amp.gain, at, env, each);
    amp.connect(dest);
    const voice = startTimbre(ctx, amp, note.timbre, clamp(note.freq, 20, 20000, 440), at);
    voice.onended = () => {
      amp.disconnect();
      if (--left === 0) src.onended?.();
    };
    voice.stop(end + MIN_RELEASE);
    return { amp, voice, end };
  });
  return {
    end: Math.max(t0, ...notes.map((n) => n.end)),
    src,
    notes,
    /** Steal: fade every note out from `now` over STEAL_FADE and stop it. @param {number} now */
    fade(now) {
      for (const { amp, voice } of notes) {
        holdAt(amp.gain, now);
        amp.gain.linearRampToValueAtTime(0, now + STEAL_FADE);
        voice.stop(now + STEAL_FADE + MIN_RELEASE);
      }
    },
  };
}
