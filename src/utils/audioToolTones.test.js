/**
 * The Tool_Channel tones and the tether hum (task 32.2; design §35): the
 * ticks, swoops and blips are short sines on the Consonance_Scale, a grab
 * above a release and a swoop rising wider for a harder kick, none louder
 * than the softest bond note at the default mix; the hum's pitch and level
 * are non-decreasing in |F|/cap, it starts only for a force fraction, fades
 * in, is re-armed with its fall, and fades out and stops on release.
 *
 * **Validates: Requirements 42.9, 42.10**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createAudioEngine } from './audioEngine.js';
import { MIX_DEFAULTS } from './audioChannels.js';
import { NOTE_PEAK } from './audioNotes.js';
import { KEYS, SCALES, isInScale } from './audioScale.js';
import { envelopeLength } from './audioTone.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';
import { HUM_HOLD, HUM_TAU, createToolAudio } from './audioTool.js';
import * as T from './audioToolTones.js';

test('the tones: short sines on the scale, never louder than the softest bloop at the default mix', () => {
  const bloop = NOTE_PEAK.min * MIX_DEFAULTS.formed;
  assert.ok(T.TOOL_PEAK_MAX * MIX_DEFAULTS.tool <= bloop, 'the loudest tool sound under any bloop');
  assert.ok(T.humLevel(1) <= T.TOOL_PEAK_MAX && T.humLevel(0) < T.humLevel(1));
  for (const scale of Object.keys(SCALES))
    for (const key of KEYS) {
      const tones = [T.tickTone('grab', scale, key), T.tickTone('release', scale, key)];
      for (const e of [0, 50, 400, 5000]) tones.push(T.swoopTone(e, scale, key));
      for (const el of ['H', 'C', 'O', 'Na', 'Cl'])
        tones.push(T.blipTone(el, undefined, true, scale, key));
      for (const t of tones) {
        const end = t.freq * (t.glide ?? 1);
        assert.ok(isInScale(t.freq, scale, key) && isInScale(end, scale, key), `${scale} ${key}`);
        assert.equal(t.type, 'sine');
        assert.ok(t.peak > 0 && t.peak <= T.TOOL_PEAK_MAX);
        assert.ok(envelopeLength(t.env) <= 0.3, 'short');
      }
      const [grab, release] = tones;
      assert.ok(grab.freq > release.freq, 'a grab ticks up, a release down');
      const swoops = tones.slice(2, 6);
      assert.ok(
        swoops.every((s, i) => s.glide > 1 && (!i || s.glide >= swoops[i - 1].glide)),
        'rising, wider for a harder kick',
      );
    }
});

/** Property 49 (the hum half, by example and over random fractions). **Validates: Requirements 42.10** */
test('the tether hum: pitch non-decreasing in |F|/cap; silent without a force; fades in, holds, fades out on release', () => {
  const unit = fc.double({ min: -0.5, max: 1.5, noNaN: true });
  const tuning = fc.record({
    scale: fc.constantFrom(...Object.keys(SCALES)),
    key: fc.constantFrom(...KEYS),
  });
  fc.assert(
    fc.property(unit, unit, tuning, (a, b, { scale, key }) => {
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      assert.ok(T.humPitch(lo, scale, key) <= T.humPitch(hi, scale, key));
      assert.ok(T.humLevel(lo) <= T.humLevel(hi));
    }),
    { numRuns: 300 },
  );
  assert.deepEqual(
    [T.humPitch(0), T.humPitch(1)].map(Math.round),
    [262, 523],
    'C4 at rest, C5 at the cap',
  );
  const ctx = fakeAudioContext();
  const engine = createAudioEngine({ createContext: () => /** @type {any} */ (ctx), softStart: 0 });
  engine.enable();
  const tool = createToolAudio(engine);
  const oscs = () => nodesOf(ctx, 'oscillator');
  for (const f of [null, undefined, NaN, -1]) assert.equal(tool.tetherHum(f), null);
  assert.deepEqual([oscs().length, tool.humming], [0, false], 'no force fraction: silent');
  const freqs = [];
  for (const f of [0, 0.2, 0.5, 0.5, 0.9, 1, 1]) {
    ctx.currentTime += 1 / 60;
    freqs.push(tool.tetherHum(f).freq);
  }
  assert.ok(
    freqs.every((v, i) => !i || v >= freqs[i - 1]),
    `rising with the pull: ${freqs.map(Math.round)}`,
  );
  const [hum] = oscs();
  const g = hum.outputs[0].gain;
  const targets = g.calls.filter((c) => c[0] === 'target');
  assert.deepEqual(targets[0].slice(1), [T.humLevel(0), 1 / 60, HUM_TAU.level], 'faded in from 0');
  assert.deepEqual(
    targets.at(-1).slice(1),
    [0, ctx.currentTime + HUM_HOLD, HUM_TAU.fade],
    'falls if not re-armed',
  );
  assert.equal(tool.tetherHum(null), null);
  assert.deepEqual(
    [lastTarget(g), hum.stops.length, tool.humming],
    [0, 1, false],
    'released: faded and stopped',
  );
  tool.tetherHum(0.3);
  assert.equal(oscs().length, 2, 'the next grab fades a new hum in');
});
