/**
 * The Mixer_Channel set (task 26.6): the channels and their submixes, the
 * retuned defaults (the bond notes leading, the pad under them, the strum
 * raised), the headroom tops (≈ +6 dB, 1 for noise), the uniform Calm caps
 * (CALM_SCALE of each default, never above it), a muted or zero channel's
 * gain at 0, and the noise texture off by default: the default graph and a
 * Snapshot run build no noise source until the noise channel is raised. The
 * Tool_Channel (task 32.2): on the events submix at 0.5, Calm 0.3, top 1.
 *
 * **Validates: Requirements 33.29, 33.30, 33.31, 33.32, 33.36, 42.8, 42.12**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  CALM_CAPS,
  CALM_SCALE,
  CHANNELS,
  CHANNEL_NAMES,
  HEADROOM_DB,
  MIX_DEFAULTS,
  channelGains,
  clampLevel,
  headroom,
  levelCeiling,
} from './audioChannels.js';
import { nodesOf } from './audioTestKit.js';
import { mixerRig } from './audioMixerKit.js';

test('one channel per source on its submix; no species channel (folded into the pad)', () => {
  const names = ['pad', 'formed', 'broken', 'clicks', 'strum', 'cue', 'noise', 'geiger'];
  assert.deepEqual(CHANNEL_NAMES, [...names, 'radiation', 'tool']);
  const sub = Object.fromEntries(CHANNEL_NAMES.map((n) => [n, CHANNELS[n].submix]));
  assert.deepEqual(sub, {
    ...{ pad: 'ambience', noise: 'ambience', clicks: 'collisions', geiger: 'events' },
    ...{ formed: 'events', broken: 'events', strum: 'events', cue: 'events', tool: 'events' },
    radiation: 'events',
  });
  const want = { master: 0.8, pad: 0.25, formed: 0.7, broken: 0.7, clicks: 0.5, strum: 1.3 };
  const rest = { cue: 0.6, noise: 0, geiger: 0.5, radiation: 0.5, tool: 0.5 };
  assert.deepEqual(MIX_DEFAULTS, { ...want, ...rest });
});

test('the Tool_Channel (task 32.2): events submix, a modest 0.5, Calm at CALM_SCALE, +6 dB top', () => {
  const { submix, level, calm, ceiling } = CHANNELS.tool;
  assert.deepEqual([submix, level, calm, ceiling], ['events', 0.5, 0.3, 1]);
  assert.equal(calm, Math.round(level * CALM_SCALE * 100) / 100, 'Calm caps it like every channel');
  assert.ok(Math.abs(20 * Math.log10(ceiling / level) - HEADROOM_DB) < 0.1, 'the fader top');
  assert.equal(level, CHANNELS.clicks.level, 'as modest as the clicks');
  assert.deepEqual([clampLevel('tool', 2), clampLevel('tool', -1)], [1, 0]);
  assert.deepEqual(
    [channelGains(MIX_DEFAULTS).tool, channelGains(MIX_DEFAULTS, { tool: true }).tool],
    [0.5, 0],
  );
});

test('each fader tops out about 6 dB above its default (1 for noise); Calm caps every channel at CALM_SCALE of it', () => {
  const tops = Object.fromEntries(CHANNEL_NAMES.map((n) => [n, levelCeiling(n)]));
  assert.deepEqual(tops, {
    pad: 0.5,
    formed: 1.4,
    broken: 1.4,
    clicks: 1,
    strum: 2.59,
    cue: 1.2,
    noise: 1,
    geiger: 1,
    radiation: 1,
    tool: 1,
  });
  assert.equal(levelCeiling('master'), 1);
  for (const n of CHANNEL_NAMES) {
    const { level, ceiling } = CHANNELS[n];
    if (level > 0) assert.ok(Math.abs(20 * Math.log10(ceiling / level) - HEADROOM_DB) < 0.1, n);
    assert.ok(CALM_CAPS[n] <= level, `${n}: Calm never above the default`);
    assert.ok(Math.abs(CALM_CAPS[n] - CALM_SCALE * level) <= 0.005, `${n}: the uniform Calm cap`);
  }
  assert.ok(CALM_SCALE >= 0.5 && CALM_SCALE <= 0.6);
  const calm = { master: 0.7, pad: 0.15, formed: 0.42, broken: 0.42, clicks: 0.3, strum: 0.78 };
  const rest = { cue: 0.36, noise: 0, geiger: 0.3, radiation: 0.3, tool: 0.3 };
  assert.deepEqual(CALM_CAPS, { ...calm, ...rest });
  assert.deepEqual([headroom(0), headroom(0.25), headroom(0.9)], [1, 0.5, 1.8]);
  assert.deepEqual(
    [clampLevel('formed', 3), clampLevel('pad', -2), clampLevel('x', 2)],
    [1.4, 0, 1],
  );
});

/** Property 37 (the gain part). **Validates: Requirements 33.31, 33.32** */
test('a muted or zero channel gets gain 0; every other channel gets its level', () => {
  const name = fc.constantFrom(...CHANNEL_NAMES);
  const levels = fc.record(
    Object.fromEntries(
      CHANNEL_NAMES.map((n) => [n, fc.double({ min: 0, max: levelCeiling(n), noNaN: true })]),
    ),
  );
  fc.assert(
    fc.property(levels, fc.array(name), (lv, muted) => {
      const mutes = Object.fromEntries(muted.map((n) => [n, true]));
      const g = channelGains(lv, mutes);
      for (const n of CHANNEL_NAMES) assert.equal(g[n], mutes[n] ? 0 : lv[n], n);
    }),
    { numRuns: 200 },
  );
  assert.equal(channelGains(MIX_DEFAULTS).noise, 0, 'the noise channel is silent by default');
});

test('noise defaults to 0: no buffer source until the noise channel is raised', () => {
  const { made, engine, mixer, gesture, run } = mixerRig();
  gesture();
  run(30, 300);
  const sources = () => nodesOf(made[0], 'buffersource');
  assert.equal(sources().length, 0, 'the default graph and its Snapshots build no noise source');
  mixer.set({ mutes: { noise: true }, noise: 0.5 });
  run(30, 300);
  assert.equal(sources().length, 0, 'raised but muted: still none');
  mixer.set({ mutes: { noise: false } });
  run(30, 300);
  const n = sources().length;
  assert.ok(n > 0, `raised: the texture starts (${n} grains)`);
  assert.ok(
    sources().every((s) => feedsNoise(s, engine.bus.channel.noise)),
    'on the noise channel',
  );
  mixer.set({ noise: 0 });
  run(30, 300);
  assert.equal(sources().length, n, 'back to 0: no new grain');
});

/** Whether `node` reaches `dest`. @param {any} node @param {any} dest @returns {boolean} */
const feedsNoise = (node, dest) =>
  node === dest || (node.outputs ?? []).some((/** @type {any} */ o) => feedsNoise(o, dest));
