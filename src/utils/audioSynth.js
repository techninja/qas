/**
 * Audio_Engine facade (Phase 3, design §12): the page's one engine, its
 * Audio_Mixer, the legacy one-shot sounds played through it, and the engine's
 * public names, so `bondManager.js`, `reactionRules.js`, `reactions.js`, and
 * the Toolbar Audio toggle keep working.
 *
 * Off by default (Req 17.4, 23.1). Only `initAudioIfNeeded()`, which the
 * Toolbar toggle's click and the armed first gesture call, creates or resumes
 * the AudioContext; `playQuantumSound` and the mixer never do, so nothing is
 * created before a gesture. `stopAudio()`, the toggle's off, fades the engine
 * to silence and then suspends the context.
 *
 * Soft_Start (design §26, Req 33.23–33.25): audio is silent and unmuted on
 * every load (`SimState.audioEnabled` starts false, and neither it nor the
 * mute is in `ui.audio`); each enable fades the output in over SOFT_START_S
 * and starts the Snapshot reader afresh, so its first Snapshot sounds no event.
 * Audio_Arm (design §35, Req 42.2, 42.5): an enable stores `ui.audio.arm`
 * and `stopAudio` clears it, through the mixer, which writes the record; an
 * armed load waits for the first gesture (`sandboxAudio.js`).
 * @module utils/audioSynth
 */

import SimState from '#store/SimState.js';
import { onSnapshot } from '#sim/snapshotTick.js';
import { lastView } from '#sim/renderPick.js';
import { createAudioEngine } from '#utils/audioEngine.js';
import { couplingCurve, createAudioMixer } from '#utils/audioMixer.js';
import { loadAudioPrefs } from '#utils/audioPrefs.js';
import { selectionIds } from '#utils/audioPan.js';
import { createSnapshotAudio } from '#utils/audioSnapshot.js';
import { legacyTone } from '#utils/audioSynthTones.js';

export { createAudioEngine, browserAudioContext } from '#utils/audioEngine.js';
export { VOICE_BUDGET, voicePriority, pickVictim, createVoicePool } from '#utils/audioVoices.js';
export {
  CEILING,
  LIMITER,
  SUBMIXES,
  eventGain,
  busGains,
  buildMasterBus,
} from '#utils/audioBus.js';
export { envelopeAt, makeAdsr, startTone } from '#utils/audioTone.js';
export { AUDIO_DEFAULTS, loadAudioPrefs, saveAudioPrefs } from '#utils/audioPrefs.js';
export { SCALES, KEYS, quantise } from '#utils/audioScale.js';
export { createSnapshotAudio } from '#utils/audioSnapshot.js';
export { COUPLING, couplingLevel } from '#utils/audioAmbience.js';
export { CALM_CURVE, CALM_LEVELS, createAudioMixer } from '#utils/audioMixer.js';
export { legacyTone } from '#utils/audioSynthTones.js';

/** Time (ms) from turning audio off to suspending the context: the voices and master have faded. */
export const SUSPEND_AFTER_MS = 250;

/** @type {ReturnType<typeof createAudioEngine> | null} */
let engine = null;
/** @type {ReturnType<typeof createSnapshotAudio> | null} */
let reader = null;
/** @type {ReturnType<typeof createAudioMixer> | null} */
let mixer = null;
/** Enables so far, each a Soft_Start: the radiation audio's first-delivery rule reads it. */
let starts = 0;
export const audioStarts = () => starts;

/** The page's Audio_Engine: created silent, with no AudioContext, on first use. */
export function audioEngine() {
  return (engine ??= createAudioEngine({ prefs: loadAudioPrefs() }));
}

/** The page's Snapshot reader, or null before the first enable gesture. */
export const snapshotAudio = () => reader;

/** The page's Audio_Mixer (`ui.audio`) over the page's engine and reader; never enables audio. */
export function audioMixer() {
  return (mixer ??= createAudioMixer({ engine: audioEngine(), reader: snapshotAudio }));
}

/**
 * Enable the engine. Call only from a user gesture: the first call creates
 * the AudioContext, later calls resume it if it was suspended. Once there is
 * a context, each new Snapshot is sounded while audio is on; while it is off
 * the reader forgets its last Snapshot and the Element_Chord pad fades. Each
 * call is a Soft_Start: the output fades in and the reader starts afresh. An
 * enable that sounds stores the Audio_Arm.
 * @returns {boolean} false, with a warning, when there is no Web Audio or the context fails
 */
export function initAudioIfNeeded() {
  const m = audioMixer();
  const e = audioEngine();
  let on = false;
  try {
    on = e.enable();
  } catch (err) {
    console.warn('[qas] audio: the AudioContext failed; audio stays off:', err);
    return false;
  }
  if (!on) console.warn('[qas] audio: no Web Audio in this browser; audio stays off');
  else if (!m.state().arm) m.set({ arm: true }); // a later load arms audio (Req 42.2)
  SimState.audioCtx = /** @type {AudioContext | null} */ (e.context);
  reader?.reset(); // a fresh start: the first Snapshot after an enable sounds nothing (Req 33.25)
  starts++;
  if (!on || reader) return on;
  const { scale, key, preset } = m.state();
  const curve = couplingCurve({ preset });
  // Events sound where the renderer last drew them (Req 23.17), read-only.
  const selection = () => selectionIds(SimState);
  const r = (reader = createSnapshotAudio(e, { scale, key, curve, view: lastView, selection }));
  m.apply(); // the mixer reaches the new reader: its noise channel level, too
  onSnapshot((snap) => void (SimState.audioEnabled ? r.frame(snap) : r.reset()));
  return true;
}

/**
 * Turn audio off (the Toolbar toggle): fade every voice, glide the master to
 * 0, fade the Element_Chord pad and any noise texture, and clear the
 * Audio_Arm; then, SUSPEND_AFTER_MS later, suspend the AudioContext unless
 * audio was turned on again.
 * @returns {Promise<void>} settles once the context is suspended or left running
 */
export function stopAudio() {
  engine?.disable();
  reader?.reset();
  if (mixer?.state().arm) mixer.set({ arm: false }); // the next load stays off (Req 42.5)
  const ctx = /** @type {AudioContext | null} */ (engine?.context ?? null);
  if (!ctx || typeof ctx.suspend !== 'function') return Promise.resolve();
  return new Promise((done) => setTimeout(done, SUSPEND_AFTER_MS)).then(() => {
    if (engine?.enabled || ctx.state !== 'running') return;
    return ctx.suspend().catch((err) => console.warn('[qas] audio: suspend failed:', err));
  });
}

/**
 * Play a legacy bond, break, or tunnel sound through the Voice_Budget. Silent
 * while audio is off or before the enable gesture. Page-side reaction sounds
 * follow the user's own action, so they count as at the focus.
 * @param {'bond'|'break'|'tunnel'} type
 * @param {number} [energyKj]
 */
export function playQuantumSound(type, energyKj = 300) {
  if (!SimState.audioEnabled) return;
  const e = audioEngine();
  if (!e.enabled) return;
  const channel = type === 'break' ? 'broken' : 'formed'; // a tunnel chirp rides the formed fader
  e.play({
    bus: 'events',
    channel,
    energy: energyKj,
    proximity: 1,
    tone: legacyTone(type, energyKj),
  });
}
