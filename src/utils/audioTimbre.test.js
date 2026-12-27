/**
 * Element_Note timbres (task 26.1) over the fake AudioContext: the sine, the
 * low-passed triangle and the FM bells build their node chains into the
 * caller's gain, glide together to a new note, stop every oscillator, and
 * disconnect once ended.
 *
 * **Validates: Requirements 33.13**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BELLS, LOWPASS_Q, cutoffOf, startTimbre } from './audioTimbre.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';

/** A started source in `timbre` at 330 Hz into a fresh gain. @param {string} timbre */
function rig(timbre) {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const dest = ctx.createGain();
  const voice = startTimbre(ctx, dest, timbre, 330, 0.5);
  return { ctx, dest, voice, oscs: nodesOf(ctx, 'oscillator') };
}

test('a sine and an unknown timbre are one sine oscillator into the gain', () => {
  for (const timbre of ['sine', 'bogus']) {
    const { dest, oscs } = rig(timbre);
    assert.deepEqual(
      oscs.map((o) => [o.type, o.outputs[0], o.started, o.frequency.calls[0]]),
      [['sine', dest, 0.5, ['set', 330, 0.5]]],
    );
  }
});

test('a triangle goes through a flat low-pass that follows the note', () => {
  const { ctx, dest, voice, oscs } = rig('triangle');
  const [lp] = nodesOf(ctx, 'biquad');
  const chain = [oscs[0].type, oscs[0].outputs[0], lp.type, lp.outputs[0]];
  assert.deepEqual(chain, ['triangle', lp, 'lowpass', dest]);
  assert.deepEqual([lp.Q.calls[0][1], lp.frequency.calls[0][1]], [LOWPASS_Q, cutoffOf(330)]);
  voice.setFreq(440, 1, 0.08);
  assert.deepEqual([lastTarget(oscs[0].frequency), lastTarget(lp.frequency)], [440, cutoffOf(440)]);
  assert.equal(cutoffOf(1e5), 6000, 'the cutoff is capped');
});

test('a bell is a sine carrier frequency-modulated by a settling index', () => {
  for (const timbre of /** @type {const} */ (['bell', 'softBell'])) {
    const { ctx, dest, voice, oscs } = rig(timbre);
    const { ratio, strike, sustain, settle } = BELLS[timbre];
    const [carrier, mod] = oscs;
    const depth = mod.outputs[0];
    const chain = [carrier.type, carrier.outputs[0], depth.outputs[0]];
    assert.deepEqual(chain, ['sine', dest, carrier.frequency]);
    assert.equal(mod.frequency.calls[0][1], ratio * 330);
    assert.deepEqual(depth.gain.calls, [
      ['set', strike * ratio * 330, 0.5],
      ['target', sustain * ratio * 330, 0.5, settle],
    ]);
    voice.setFreq(220, 1, 0.08);
    assert.deepEqual(
      [lastTarget(carrier.frequency), lastTarget(mod.frequency), lastTarget(depth.gain)],
      [220, ratio * 220, sustain * ratio * 220],
    );
    voice.stop(2);
    assert.deepEqual([carrier.stops, mod.stops], [[2], [2]]);
    let ended = 0;
    voice.onended = () => ended++;
    carrier.onended();
    assert.equal(ended, 1);
    assert.ok(ctx.nodes.every((/** @type {any} */ n) => n === dest || n.outputs.length === 0));
  }
});
