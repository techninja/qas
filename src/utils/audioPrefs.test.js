/**
 * The `ui.audio` record (task 17.1): the mixer defaults, a round trip, levels
 * clamped to [0, 1], wrong kinds back to the defaults, and the master enable
 * never stored or restored, so audio is off on every load.
 *
 * **Validates: Requirements 17.4, 23.1, 23.5, 23.12**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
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

test('the defaults: four levels, a pentatonic scale, coupling on, no preset, and no enable flag', () => {
  assert.deepEqual(Object.keys(AUDIO_DEFAULTS), [
    'master',
    'ambience',
    'events',
    'collisions',
    'scale',
    'key',
    'tempCoupling',
    'preset',
  ]);
  assert.ok(Object.isFrozen(AUDIO_DEFAULTS));
  assert.deepEqual(loadAudioPrefs(memoryStorage()), { ...AUDIO_DEFAULTS });
});

test('the record round-trips through ui.audio without any enable flag', () => {
  const s = memoryStorage();
  const prefs = {
    ...AUDIO_DEFAULTS,
    master: 0.4,
    scale: 'dorian',
    key: 'D',
    tempCoupling: false,
    enabled: true,
  };
  assert.equal(saveAudioPrefs(prefs, s), true);
  const stored = JSON.parse(s.map.get('ui.audio'));
  assert.equal('enabled' in stored, false, 'the master enable is not stored');
  const { enabled, ...rest } = prefs;
  assert.equal(enabled, true);
  assert.deepEqual(loadAudioPrefs(s), rest);
  // A record that somehow holds an enable flag still restores without it.
  s.setItem('ui.audio', JSON.stringify({ ...stored, enabled: true }));
  assert.equal('enabled' in loadAudioPrefs(s), false);
});

test('levels clamp to [0, 1] and wrong kinds fall back to the defaults', () => {
  const got = sanitizeAudioPrefs({
    master: 3,
    ambience: -1,
    events: NaN,
    collisions: '0.5',
    scale: '',
    key: 7,
    preset: 'yes',
  });
  assert.deepEqual(got, { ...AUDIO_DEFAULTS, master: 1, ambience: 0 });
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
