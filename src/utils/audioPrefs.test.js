/**
 * The `ui.audio` record (tasks 17.1 and 26.6): the mixer defaults (the
 * master and one level per Mixer_Channel), a round trip, levels clamped to
 * [0, their fader top], wrong kinds back to the defaults, the master enable
 * and every mute never stored or restored, and the four-fader migration
 * (Property 38): the old defaults land on the new defaults, every other
 * level keeps its share of its default, and it is idempotent. The Audio_Arm
 * (task 32.1): off on a first visit, stored and cleared beside the levels,
 * and off for an older record or a wrong kind.
 *
 * **Validates: Requirements 17.4, 23.1, 23.5, 23.12, 33.31, 33.32, 33.38, 33.39, 42.1, 42.2, 42.5, 42.6**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { CHANNELS, FOUR_FADER_DEFAULTS, MIGRATE_FROM, MIX_DEFAULTS } from './audioChannels.js';
import {
  AUDIO_DEFAULTS,
  loadAudioPrefs,
  saveAudioPrefs,
  sanitizeAudioPrefs,
} from './audioPrefs.js';

/** In-memory Web Storage. */
function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
  };
}
/** The four-fader record of task 17.5, at its defaults. */
const FOUR = { master: 0.8, ambience: 0.5, events: 0.7, collisions: 0.5 };
const CHOICES = { scale: 'pentatonic', key: 'C', tempCoupling: true, preset: false };

test('the defaults: master and ten channels, a pentatonic scale, coupling on, no preset, arm off, no enable flag', () => {
  assert.deepEqual(Object.keys(AUDIO_DEFAULTS), [
    'master',
    'pad',
    'formed',
    'broken',
    'clicks',
    'strum',
    'cue',
    'noise',
    'geiger',
    'radiation',
    'tool',
    'scale',
    'key',
    'tempCoupling',
    'preset',
    'arm',
  ]);
  assert.ok(Object.isFrozen(AUDIO_DEFAULTS));
  assert.equal(AUDIO_DEFAULTS.arm, false, 'a first visit is not armed (Req 42.1)');
  assert.equal(AUDIO_DEFAULTS.noise, 0, 'the noise texture is off by default (Req 33.31)');
  assert.deepEqual(loadAudioPrefs(memoryStorage()), { ...AUDIO_DEFAULTS });
});

test('the record round-trips through ui.audio without any enable flag or mute', () => {
  const s = memoryStorage();
  const prefs = { ...AUDIO_DEFAULTS, master: 0.4, strum: 1.2, scale: 'dorian', key: 'D' };
  const session = { enabled: true, mute: true, mutes: { pad: true } };
  assert.equal(saveAudioPrefs({ ...prefs, ...session, tempCoupling: false }, s), true);
  const stored = JSON.parse(s.map.get('ui.audio'));
  assert.deepEqual(
    ['enabled', 'mute', 'mutes'].filter((k) => k in stored),
    [],
    'none stored',
  );
  assert.deepEqual(loadAudioPrefs(s), { ...prefs, tempCoupling: false });
  // A record that somehow holds an enable flag still restores without it.
  s.setItem('ui.audio', JSON.stringify({ ...stored, ...session }));
  assert.deepEqual(
    ['enabled', 'mute', 'mutes'].filter((k) => k in loadAudioPrefs(s)),
    [],
  );
});

test('the Audio_Arm is stored and cleared beside the levels; older records load unarmed (task 32.1)', () => {
  const s = memoryStorage();
  assert.equal(loadAudioPrefs(s).arm, false, 'a first visit: no record, not armed');
  saveAudioPrefs({ ...AUDIO_DEFAULTS, master: 0.6, arm: true, enabled: true, mute: true }, s);
  const stored = JSON.parse(s.map.get('ui.audio'));
  assert.deepEqual(
    [stored.arm, stored.master, 'enabled' in stored, 'mute' in stored],
    [true, 0.6, false, false],
    'the arm is stored; the live enable and the master mute are not (Req 42.6)',
  );
  assert.equal(loadAudioPrefs(s).arm, true);
  saveAudioPrefs({ ...loadAudioPrefs(s), arm: false }, s);
  assert.equal(loadAudioPrefs(s).arm, false, 'a disable clears it');
  const { arm, ...older } = AUDIO_DEFAULTS; // the seven-channel record from before the arm
  for (const rec of [older, { ...FOUR, ...CHOICES }]) {
    s.setItem('ui.audio', JSON.stringify(rec));
    assert.deepEqual([arm, loadAudioPrefs(s).arm], [false, false], 'an older record: unarmed');
  }
  for (const bad of ['yes', 1, null]) assert.equal(sanitizeAudioPrefs({ arm: bad }).arm, false);
});

test('levels clamp to [0, their fader top] and wrong kinds fall back to the defaults', () => {
  const got = sanitizeAudioPrefs({
    master: 3,
    pad: -1,
    formed: 9,
    noise: 5,
    cue: NaN,
    clicks: '0.5',
    scale: '',
    key: 7,
    preset: 'yes',
  });
  assert.deepEqual(got, { ...AUDIO_DEFAULTS, master: 1, pad: 0, formed: 1.4, noise: 1 });
  assert.deepEqual(sanitizeAudioPrefs(null), { ...AUDIO_DEFAULTS });
  const named = (/** @type {string} */ scale, /** @type {string} */ key) => {
    const p = sanitizeAudioPrefs({ scale, key });
    return [p.scale, p.key];
  };
  assert.deepEqual(named('bogus', 'H'), ['pentatonic', 'C'], 'an unknown scale or key');
  assert.deepEqual(named('lydian', 'F#'), ['lydian', 'F#']);
  const s = memoryStorage();
  s.setItem('ui.audio', '{not json');
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.deepEqual(loadAudioPrefs(s), { ...AUDIO_DEFAULTS });
  } finally {
    console.warn = warn;
  }
});

test('a stored four-fader record migrates on load, each fader scaled from its old default to the new', () => {
  assert.deepEqual({ master: 0.8, ...FOUR_FADER_DEFAULTS }, FOUR);
  const s = memoryStorage();
  s.setItem('ui.audio', JSON.stringify({ ...FOUR, ...CHOICES }));
  assert.deepEqual(loadAudioPrefs(s), { ...AUDIO_DEFAULTS }, 'the old defaults are the new');
  s.setItem('ui.audio', JSON.stringify({ ...FOUR, ambience: 0.2, events: 0.9, collisions: 0 }));
  const got = loadAudioPrefs(s);
  // pad 0.2 × 0.25/0.5, the bond notes 0.9 × 0.7/0.7, the strum 0.9 × 1.3/0.7 = 1.671…
  const want = { master: 0.8, pad: 0.1, formed: 0.9, broken: 0.9, strum: 1.67, clicks: 0 };
  assert.deepEqual(got, { ...AUDIO_DEFAULTS, ...want, cue: CHANNELS.cue.level, noise: 0 });
  saveAudioPrefs(got, s);
  const stored = JSON.parse(s.map.get('ui.audio'));
  assert.deepEqual(
    ['ambience', 'events', 'collisions'].filter((k) => k in stored),
    [],
  );
});

/** Property 38. **Validates: Requirements 33.39** */
test('the four-fader migration keeps each fader relative to its default and is idempotent', () => {
  const unit = fc.double({ min: 0, max: 1, noNaN: true });
  const four = fc.record({ master: unit, ambience: unit, events: unit, collisions: unit });
  fc.assert(
    fc.property(four, fc.boolean(), (old, preset) => {
      const once = sanitizeAudioPrefs({ ...old, ...CHOICES, preset });
      assert.equal(once.master, old.master);
      for (const [ch, from] of Object.entries(MIGRATE_FROM)) {
        // The old fader's share of its old default, on the channel's default (0.01 grid).
        const share = (old[from] * MIX_DEFAULTS[ch]) / FOUR_FADER_DEFAULTS[from];
        assert.ok(Math.abs(once[ch] - share) <= 0.005 + 1e-12, `${ch}: ${once[ch]} vs ${share}`);
      }
      assert.deepEqual([once.cue, once.noise, once.preset], [MIX_DEFAULTS.cue, 0, preset]);
      assert.deepEqual(sanitizeAudioPrefs(once), once, 'idempotent');
      assert.deepEqual(sanitizeAudioPrefs({ ...once, ...old }), once, 'channel levels win');
    }),
    { numRuns: 200 },
  );
});
