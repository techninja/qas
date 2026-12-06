/**
 * Shared rig for the ambience node tests (`audioAmbience*.test.js`): an
 * enabled engine on the fake AudioContext and its Snapshot reader over a
 * small water-like scene (two H, one O), with readers for the master gain,
 * the noise sources, and the Element_Chord pad's low-pass and duck gain.
 * @module utils/audioAmbienceKit
 */
import assert from 'node:assert/strict';
import { createAudioEngine } from '#utils/audioEngine.js';
import { AUDIO_DEFAULTS } from '#utils/audioPrefs.js';
import { createSnapshotAudio } from '#utils/audioSnapshot.js';
import { fakeAudioContext, lastTarget, nodesOf } from '#utils/audioTestKit.js';
import { fakeSnapshot } from '#utils/audioSnapKit.js';

/** The default master fader. */
export const FADER = AUDIO_DEFAULTS.master;
/** Assert `a` is within `eps` of `b`. @param {number} a @param {number} b */
export const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

/**
 * An enabled engine and its Snapshot reader; `step` sounds a Snapshot 1/60 s
 * after the last (`extra` overrides Snapshot fields, such as `paused`), and
 * `run` sounds `n` of them and returns the last frame's result.
 * @param {unknown} [prefs]
 */
export function rig(prefs = AUDIO_DEFAULTS) {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const engine = createAudioEngine({ createContext: () => ctx, prefs });
  engine.enable();
  const audio = createSnapshotAudio(engine);
  const atoms = [{ id: 1 }, { id: 2, x: 500 }, { id: 3, el: 3, mass: 15.999, x: 900 }];
  let frame = 0;
  const step = (/** @type {number} */ temp, extra = {}) => {
    ctx.currentTime += 1 / 60;
    return /** @type {any} */ (
      audio.frame({ ...fakeSnapshot({ frame: ++frame, atoms, temp }), ...extra })
    );
  };
  const run = (/** @type {number} */ n, /** @type {number} */ temp, extra = {}) =>
    Array.from({ length: n }, () => step(temp, extra)).at(-1);
  /** Noise sources anywhere in the graph. */
  const grains = () => nodesOf(ctx, 'buffersource');
  const master = () => lastTarget(engine.bus.master.gain);
  /** The pad's duck gain (it feeds the pad channel), its low-pass, and the oscillators. */
  const pad = () => {
    const duck = nodesOf(ctx, 'gain').find((g) => g.outputs[0] === engine.bus.channel.pad);
    const lp = nodesOf(ctx, 'biquad').find((b) => b.outputs[0] === duck);
    return { duck, lp, notes: nodesOf(ctx, 'oscillator') };
  };
  return { ctx, engine, audio, step, run, grains, master, pad };
}
