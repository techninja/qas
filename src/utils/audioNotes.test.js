/**
 * The collision click's timbre (task 26.4): a short, crisp transient (a few
 * milliseconds of attack, a fast decay to silence, a quick pitch drop) on a
 * single sine partial, so it is band-limited, distinct from and much shorter
 * than the bond notes, and pitched above them; its loudness follows the
 * impact speed.
 *
 * **Validates: Requirements 33.19, 23.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLICK_PEAK, bondNote, collisionClick } from './audioNotes.js';
import { envelopeLength, makeAdsr, startTone } from './audioTone.js';
import { fakeAudioContext, paramAt } from './audioTestKit.js';

test('the click is a short transient on one partial, crisper than the bond notes', () => {
  const click = collisionClick({ wn: 700, speed: 2 });
  const env = makeAdsr(click.env);
  assert.ok(env.attack <= 0.003, 'a few ms of attack');
  assert.ok(env.decay >= 0.01 && env.decay <= 0.03, 'a 10–30 ms decay');
  assert.equal(env.sustain, 0, 'it dies away, no sustain');
  assert.ok(envelopeLength(env) <= 0.03, `${envelopeLength(env)} s in all`);
  assert.deepEqual([click.type, click.peak], ['sine', CLICK_PEAK / 2], 'one partial, no hiss');
  assert.ok(click.glide < 1, 'its pitch drops as it decays');
  for (const kind of ['formed', 'broken']) {
    const note = bondNote({ kind, wn: 700, energy: 400 });
    assert.ok(envelopeLength(makeAdsr(note.env)) > 5 * envelopeLength(env), `${kind}: longer`);
    assert.ok(click.freq > 2 * note.freq, `${kind}: the click sits above the note`);
  }
});

test('the scheduled click is silent within 15 ms and glides down', () => {
  const ctx = fakeAudioContext();
  const click = collisionClick({ wn: 700, speed: 2 });
  const voice = startTone(/** @type {any} */ (ctx), /** @type {any} */ (ctx.destination), click, 1);
  const gain = voice.amp.gain;
  const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1e-9;
  assert.ok(near(paramAt(gain, 1.002), click.peak), 'the peak at 2 ms');
  assert.ok(paramAt(gain, 1.009) < click.peak / 2, 'under half by 9 ms');
  assert.equal(paramAt(gain, 1.015), 0, 'silent by 15 ms');
  const [op, to, at] = voice.osc.frequency.calls.find((/** @type {any[]} */ c) => c[0] === 'exp');
  assert.ok(op === 'exp' && to === click.freq * click.glide && near(at, 1.014), 'an octave down');
});
