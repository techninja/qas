/**
 * The Tool_Channel's level in `ui.audio` (task 32.2; design §35): a
 * four-fader record, a seven-channel record from before the Tool_Channel,
 * and a `tool` of the wrong kind all load `tool` at its default, and
 * migrating again changes nothing; a stored level is kept, clamped to its
 * +6 dB top, and persisted like the other levels.
 *
 * **Validates: Requirements 42.12**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHANNELS } from './audioChannels.js';
import { memoryStorage } from './audioMixerKit.js';
import {
  AUDIO_DEFAULTS,
  loadAudioPrefs,
  saveAudioPrefs,
  sanitizeAudioPrefs,
} from './audioPrefs.js';

/** The four-fader record of task 17.5, at its defaults, with the choices. */
const FOUR = { master: 0.8, ambience: 0.5, events: 0.7, collisions: 0.5, scale: 'pentatonic' };

test('an older record without `tool` loads it at its default; a stored level is kept; idempotent', () => {
  const { tool, arm, ...seven } = AUDIO_DEFAULTS; // the record from before the Tool_Channel
  const s = memoryStorage();
  for (const rec of [FOUR, { ...seven, pad: 0.1 }, { ...FOUR, tool: 'x' }]) {
    s.setItem('ui.audio', JSON.stringify(rec));
    const got = loadAudioPrefs(s);
    assert.equal(got.tool, tool, `the default 0.5 from ${JSON.stringify(rec)}`);
    assert.deepEqual(sanitizeAudioPrefs(got), got, 'migrating again changes nothing');
  }
  assert.deepEqual([tool, arm], [CHANNELS.tool.level, false]);
  assert.equal(sanitizeAudioPrefs({ ...FOUR, tool: 0.2 }).tool, 0.2, 'a stored level is kept');
  assert.equal(sanitizeAudioPrefs({ tool: 5 }).tool, 1, 'clamped to its +6 dB top');
  saveAudioPrefs({ ...AUDIO_DEFAULTS, tool: 0.7 }, s);
  assert.equal(JSON.parse(s.map.get('ui.audio')).tool, 0.7, 'persisted like the other levels');
  assert.equal(loadAudioPrefs(s).tool, 0.7);
});
