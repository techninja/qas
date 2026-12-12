/**
 * The Element_Chord pad voice (design §26, Req 33.3–33.7): one sustained
 * source per chord note (`audioTimbre.js` `startTimbre`, the note's block
 * timbre) into its own gain, all through one low-pass (the brightness) and
 * one duck gain into the ambience submix, outside the Voice_Budget.
 *
 *   note source ─▶ note gain ─┐
 *   note source ─▶ note gain ─┼─▶ low-pass (brightness) ─▶ duck ─▶ dest
 *
 * Each Snapshot frame `update` glides each note gain to its weight × its
 * arpeggio sway × an entry ramp over CHORD_ATTACK, re-pitches a note whose
 * scale, key or isotope changed, fades out the note of an element that left,
 * moves the cutoff, and ducks the pad by CHORD_DUCK while event voices sound
 * (released more slowly than it falls). Every note target is re-armed per
 * frame and falls to 0 CHORD_HOLD after it, so with no Snapshot (a paused
 * sim) the pad fades on its own, like the per-species voices did; `hush`
 * fades it at once (a paused Snapshot) and `stop` fades and ends every note
 * (audio off, a reset). After a fade the notes ramp back in over CHORD_ATTACK.
 *
 * Every change is scheduled on the audio clock at the frame time, and the
 * arpeggio phase is the sum of rate × dt over the frames, with no random
 * input, so an offline render of one Snapshot sequence repeats exactly.
 * @module utils/audioChordBed
 */
import { chordCutoff, chordRate, chordSway, duckGain } from '#utils/audioChord.js';
import { elementOrder } from '#utils/audioPeriodic.js';
import { LOWPASS_Q, startTimbre } from '#utils/audioTimbre.js';

/** Seconds a note holds without a new Snapshot before it fades (the species voices' 0.4 s). */
export const CHORD_HOLD = 0.4;
/** Seconds a new or returning note takes to ramp in. */
export const CHORD_ATTACK = 0.6;
/** Time constants (s): note gain and cutoff glide, note fade, duck fall and release. */
export const CHORD_TAU = Object.freeze({ glide: 0.08, fade: 0.15, duck: 0.03, release: 0.25 });
/** Frame interval (s) assumed when the caller has none (the first frame). */
const FRAME_DT = 1 / 60;

/**
 * A pad into `dest`; call `update` once per Snapshot frame.
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} dest
 */
export function createChordBed(ctx, dest) {
  const { glide, fade } = CHORD_TAU;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = LOWPASS_Q;
  lp.frequency.value = chordCutoff(0);
  const duck = ctx.createGain();
  duck.gain.value = 1;
  lp.connect(duck);
  duck.connect(dest);
  /** @typedef {{ src: ReturnType<typeof startTimbre>, amp: GainNode, freq: number, age: number }} Voice */
  /** @type {Map<number, Voice>} */
  const live = new Map();
  let [phase, last, cutoff, ducked] = [0, -Infinity, chordCutoff(0), false];
  /** @param {boolean} on @param {number} now */
  const duckTo = (on, now) => {
    if (on === ducked) return;
    ducked = on;
    duck.gain.setTargetAtTime(on ? duckGain() : 1, now, on ? CHORD_TAU.duck : CHORD_TAU.release);
  };
  /** @param {Voice} v @param {number} now */
  const fadeOut = (v, now) => {
    v.amp.gain.cancelScheduledValues(now);
    v.amp.gain.setTargetAtTime(0, now, fade);
    v.age = 0;
  };
  /** @param {Voice} v @param {number} now */
  const release = (v, now) => (fadeOut(v, now), v.src.stop(now + 6 * fade));
  return {
    /** Sounding notes. */
    get size() {
      return live.size;
    },
    /**
     * Sound one frame of the chord at heat `h`.
     * @param {readonly import('#utils/audioChord.js').ChordNote[]} notes
     * @param {number} h - heat in [0, 1]
     * @param {number} now - audio clock, s
     * @param {number} [dt] - time since the last frame, s
     * @param {boolean} [duckOn] - event voices are sounding
     */
    update(notes, h, now, dt, duckOn = false) {
      const step = dt > 0 ? dt : FRAME_DT;
      const back = now - last > CHORD_HOLD; // the notes faded since the last frame
      last = now;
      phase = (phase + chordRate(h) * step) % 1;
      const keep = new Set(notes.map((n) => n.el));
      for (const [el, v] of live) if (!keep.has(el)) (release(v, now), live.delete(el));
      const order = [...notes].sort(
        (a, b) => a.freq - b.freq || elementOrder(a.el) - elementOrder(b.el),
      );
      order.forEach((n, k) => {
        let v = live.get(n.el);
        if (!v) {
          const amp = ctx.createGain();
          amp.gain.value = 0;
          amp.connect(lp);
          v = { src: startTimbre(ctx, amp, n.timbre, n.freq, now), amp, freq: n.freq, age: 0 };
          v.src.onended = () => amp.disconnect();
          live.set(n.el, v);
        } else if (v.freq !== n.freq) v.src.setFreq((v.freq = n.freq), now, glide);
        v.age = back ? 0 : v.age + step;
        const ramp = Math.min(1, v.age / CHORD_ATTACK);
        v.amp.gain.cancelScheduledValues(now);
        v.amp.gain.setTargetAtTime(n.gain * chordSway(phase, k, order.length) * ramp, now, glide);
        v.amp.gain.setTargetAtTime(0, now + CHORD_HOLD, fade);
      });
      cutoff = chordCutoff(h);
      lp.frequency.setTargetAtTime(cutoff, now, glide);
      duckTo(!!duckOn && live.size > 0, now);
      return { notes: live.size, cutoff, rate: chordRate(h), ducked };
    },
    /** Fade every note from `now`, keeping it for the next frame (a paused Snapshot). @param {number} now */
    hush(now) {
      for (const v of live.values()) fadeOut(v, now);
      duckTo(false, now);
      return { notes: 0, cutoff, rate: 0, ducked };
    },
    /** Fade every note out and stop it (audio off, a reset). @param {number} now */
    stop(now) {
      for (const v of live.values()) release(v, now);
      live.clear();
      duckTo(false, now);
      [phase, last] = [0, -Infinity];
    },
  };
}
