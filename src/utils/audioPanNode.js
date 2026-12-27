/**
 * The Web Audio side of the spatial attenuation (design §12, Req 23.17; task
 * 17.4, split from audioPan.js): a voice start that plays through a
 * StereoPannerNode at the event's pan, and the tone scaled by its gain. Both
 * keep the `startTone` / `startGrain` contract, so the Voice_Budget starts,
 * steals and fades a panned voice like any other.
 * @module utils/audioPanNode
 */

/**
 * A voice start (the `startTone` / `startGrain` contract) that plays into
 * `dest` through a StereoPannerNode set to `pan` (clamped to [−1, 1]); the
 * panner is disconnected when the voice's source ends. A context without a
 * StereoPanner plays the voice unpanned.
 * @template T
 * @param {(ctx: BaseAudioContext, dest: AudioNode, tone: T, t0: number) => any} start
 * @param {number} pan
 * @returns {(ctx: BaseAudioContext, dest: AudioNode, tone: T, t0: number) => any}
 */
export function pannedStart(start, pan) {
  const value = Number.isFinite(pan) ? Math.min(1, Math.max(-1, pan)) : 0;
  return (ctx, dest, tone, t0) => {
    if (typeof ctx.createStereoPanner !== 'function') return start(ctx, dest, tone, t0);
    const node = ctx.createStereoPanner();
    node.pan.setValueAtTime(value, t0);
    node.connect(dest);
    const voice = start(ctx, node, tone, t0);
    const src = voice?.osc ?? voice?.src;
    const ended = src?.onended;
    if (src) {
      src.onended = (/** @type {Event} */ ev) => {
        ended?.call(src, ev);
        node.disconnect();
      };
    }
    return voice;
  };
}

/**
 * The voice start for a Spot: panned once the event is placed in a drawn
 * view, the given start otherwise.
 * @template {Function} S
 * @param {S} start
 * @param {import('#utils/audioPan.js').Spot | undefined} spot
 * @returns {S}
 */
export const spotStart = (start, spot) =>
  spot?.placed ? /** @type {any} */ (pannedStart(/** @type {any} */ (start), spot.pan)) : start;

/**
 * Tone `tone` with its peak scaled by the Spot's gain (no Spot: unchanged).
 * @template {{ peak: number }} T
 * @param {T} tone
 * @param {import('#utils/audioPan.js').Spot | undefined} spot
 * @returns {T}
 */
export const spotTone = (tone, spot) => (spot ? { ...tone, peak: tone.peak * spot.gain } : tone);
