/**
 * The Mixer_Channel nodes (design §26, Req 33.29, 33.32–33.35; task 26.6):
 * one GainNode per channel (`audioChannels.js`) into its submix, each with an
 * activity meter tapped off it (`audioMeter.js`).
 *
 *   source ─▶ channel gain ─┬─▶ submix
 *                           └─▶ analyser (output unconnected)
 *
 * Every channel is built with the Master_Bus, silent until the first bus
 * update, and never rebuilt: a level or mute change is one setTargetAtTime
 * on its gain, heard within a frame. A source asks `input(name, submix)` for
 * its channel's gain; an unknown name gets its submix's default channel, so
 * nothing bypasses the faders.
 * @module utils/audioChannelBus
 */
import { CHANNELS, CHANNEL_NAMES, DEFAULT_CHANNEL } from '#utils/audioChannels.js';
import { tapMeter } from '#utils/audioMeter.js';

/**
 * Build every channel gain, starting at 0, into its submix in `submix`.
 * @param {BaseAudioContext} ctx
 * @param {Record<string, AudioNode>} submix
 * @param {number} smooth - time constant (s) of a gain change
 */
export function buildChannels(ctx, submix, smooth) {
  /** @type {Record<string, GainNode>} */
  const gain = {};
  /** @type {Record<string, AnalyserNode | null>} */
  const meter = {};
  for (const name of CHANNEL_NAMES) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(submix[CHANNELS[name].submix]);
    gain[name] = g;
    meter[name] = tapMeter(ctx, g);
  }
  /** @param {string | undefined} name */
  const known = (name) => !!name && Object.hasOwn(gain, name);
  return {
    gain,
    meter,
    /**
     * The gain a source of channel `name` on submix `bus` feeds.
     * @param {string} [name]
     * @param {string} [bus]
     * @returns {GainNode}
     */
    input: (name, bus = 'events') =>
      known(name) ? gain[name] : gain[DEFAULT_CHANNEL[bus] ?? DEFAULT_CHANNEL.events],
    /**
     * Glide every channel gain to its target from `now`.
     * @param {Record<string, number>} targets
     * @param {number} now
     */
    apply(targets, now) {
      for (const name of CHANNEL_NAMES)
        gain[name].gain.setTargetAtTime(targets[name] ?? 0, now, smooth);
    },
  };
}
