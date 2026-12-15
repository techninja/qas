/**
 * The Geiger tick (subatomic-expansion task 3.14; Req 19.2; design Component
 * 11): the sound of one Geiger–Müller pulse, as a counter's small speaker
 * makes it. A tube's pulse has the same size whatever the particle or its
 * energy, so every tick is the same waveform at the same level (the rate law
 * of `audioGeiger.js` aside), and it is unpitched: not on the
 * Consonance_Scale.
 *
 * The waveform is a transducer's impulse response, computed, not noise: two
 * heavily damped modes (TICK_MODES, Q about 3) started at their crest, so the
 * onset is a step from silence (the broadband "t") and the ring dies within
 * a millisecond (the "k"). It lasts TICK_S, about a sixth of a collision
 * click's 19 ms, and its energy sits around 2.6 and 5.8 kHz, above the
 * clicks' band (sine ticks capped at 3.52 kHz, `audioNotes.js`), so the two
 * are told apart. One buffer per context, built at the first tick; each tick
 * is a buffer source through its own gain (the tick's peak).
 * @module utils/audioGeigerTick
 */

/** The tick's length, s. */
export const TICK_S = 0.003;
/** The damped modes: frequency (Hz, at most 0.45 of the sample rate), decay time (s), weight. */
export const TICK_MODES = Object.freeze([
  Object.freeze({ hz: 2600, tau: 0.0004, amp: 1 }),
  Object.freeze({ hz: 5800, tau: 0.00018, amp: 0.7 }),
]);

/** @type {WeakMap<object, AudioBuffer>} */
const buffers = new WeakMap();

/**
 * The tick at sample rate `rate`: TICK_S of samples, peak 1, the last one 0.
 * @param {number} rate  Hz
 * @returns {Float32Array}
 */
export function tickWave(rate) {
  const out = new Float32Array(Math.max(2, Math.round(TICK_S * rate)));
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    let v = 0;
    for (const m of TICK_MODES)
      v += m.amp * Math.exp(-t / m.tau) * Math.cos(2 * Math.PI * Math.min(m.hz, 0.45 * rate) * t);
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  for (let i = 0; i < out.length; i++) out[i] /= peak || 1;
  out[out.length - 1] = 0;
  return out;
}

/** The context's tick buffer, made once. @param {BaseAudioContext} ctx */
export function tickBuffer(ctx) {
  let buf = buffers.get(ctx);
  if (!buf) {
    const rate = ctx.sampleRate || 48000;
    const wave = tickWave(rate);
    buf = ctx.createBuffer(1, wave.length, rate);
    buf.getChannelData(0).set(wave);
    buffers.set(ctx, buf);
  }
  return buf;
}

/**
 * Start one tick of peak `peak` into `dest` at `t0`.
 * @param {BaseAudioContext} ctx @param {AudioNode} dest @param {number} peak @param {number} t0
 * @returns {{ at: number, end: number, peak: number, src: AudioBufferSourceNode, amp: GainNode }}
 */
export function startTick(ctx, dest, peak, t0) {
  const src = ctx.createBufferSource();
  src.buffer = tickBuffer(ctx);
  const amp = ctx.createGain();
  amp.gain.value = peak;
  src.connect(amp);
  amp.connect(dest);
  src.onended = () => (src.disconnect(), amp.disconnect());
  src.start(t0);
  return { at: t0, end: t0 + TICK_S, peak, src, amp };
}
