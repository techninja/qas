/**
 * The Audio toggle and the Audio_Arm (task 32.1, sandboxAudio.js) over the
 * page's own engine and mixer, with a recording AudioContext and an
 * in-memory local storage, in page-session order: a first visit stays off
 * and unarmed; an armed load creates no AudioContext until its first
 * gesture, which starts audio once with the Soft_Start fade-in and removes
 * the listener; an enable stores `ui.audio.arm` and an off clears it; the
 * live master enable and the master mute are never stored.
 *
 * **Validates: Requirements 42.1, 42.2, 42.3, 42.4, 42.5, 42.6**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { audioEngine, audioMixer } from '#utils/audioSynth.js';
import { SOFT_START_S } from '#utils/audioSoftStart.js';
import { fakeAudioContext, paramAt } from '#utils/audioTestKit.js';
import { audioArmed, bindAudioArm, toggleAudio } from './sandboxAudio.js';

const made = /** @type {ReturnType<typeof fakeAudioContext>[]} */ ([]);
/** A global AudioContext constructor that records each context it makes. */
class FakeAudioContext {
  constructor() {
    const ctx = fakeAudioContext();
    made.push(ctx);
    return /** @type {any} */ (ctx);
  }
}
/** @type {any} */ (globalThis).AudioContext = FakeAudioContext;
const store = new Map();
/** @type {any} */ (globalThis).localStorage = {
  getItem: (/** @type {string} */ k) => store.get(k) ?? null,
  setItem: (/** @type {string} */ k, /** @type {string} */ v) => void store.set(k, String(v)),
};
const stored = () => JSON.parse(store.get('ui.audio') ?? 'null');

/** A real Event of `type` with the pointer or key fields set. @param {string} type @param {object} [fields] */
const ev = (type, fields = {}) => Object.assign(new Event(type, { cancelable: true }), fields);

test('a first visit: no stored record, so no arm, audio off, and a gesture starts nothing', () => {
  const page = new EventTarget();
  assert.equal(bindAudioArm(page), false);
  assert.deepEqual(
    [audioArmed(), SimState.audioEnabled, made.length, stored()],
    [false, false, 0, null],
  );
  page.dispatchEvent(ev('pointerdown', { pointerType: 'mouse' }));
  assert.deepEqual([SimState.audioEnabled, made.length], [false, 0]);
});

test('an armed load: no AudioContext before the first gesture, which starts audio with the Soft_Start, once', () => {
  store.set('ui.audio', JSON.stringify({ arm: true })); // stored by an earlier visit's enable
  const page = new EventTarget();
  assert.equal(bindAudioArm(page), true);
  assert.equal(bindAudioArm(page), false, 'armed once per load');
  assert.deepEqual([audioArmed(), SimState.audioEnabled, made.length], [true, false, 0]);
  assert.equal(audioEngine().context, null, 'no AudioContext before the gesture (Req 42.4)');
  page.dispatchEvent(ev('pointerdown', { pointerType: 'touch' }));
  assert.equal(made.length, 0, 'a touch down grants no activation yet');
  page.dispatchEvent(ev('pointerup', { pointerType: 'touch' }));
  assert.deepEqual([made.length, SimState.audioEnabled, audioArmed()], [1, true, false]);
  const fade = audioEngine().bus.fade.gain;
  assert.deepEqual(
    [paramAt(fade, 0), paramAt(fade, SOFT_START_S / 2), paramAt(fade, SOFT_START_S)],
    [0, 0.25, 1],
    'from silence, a quarter halfway, full at the end of the Soft_Start (Req 42.3)',
  );
  const calls = fade.calls.length;
  page.dispatchEvent(ev('pointerdown', { pointerType: 'mouse' }));
  page.dispatchEvent(ev('keydown', { key: 'a' }));
  assert.deepEqual([made.length, fade.calls.length], [1, calls], 'the listener removed itself');
  assert.equal(stored().arm, true, 'still armed for the next load');
});

test('an off clears the arm and an on stores it; the live enable and the master mute are never stored', () => {
  toggleAudio(); // off, from the toggle's click
  assert.deepEqual([SimState.audioEnabled, stored().arm], [false, false], 'Req 42.5');
  assert.equal(bindAudioArm(new EventTarget()), false, 'so the next load stays off');
  toggleAudio(); // on
  assert.deepEqual([SimState.audioEnabled, stored().arm, made.length], [true, true, 1], 'Req 42.2');
  audioMixer().set({ mute: true, master: 0.5 });
  const rec = stored();
  assert.deepEqual(
    [rec.master, ['enabled', 'audioEnabled', 'mute', 'muted', 'mutes'].filter((k) => k in rec)],
    [0.5, []],
    'the levels and the arm are stored, no enable or mute (Req 42.6)',
  );
  audioMixer().set({ mute: false });
  toggleAudio();
  assert.deepEqual([SimState.audioEnabled, stored().arm], [false, false]);
});
