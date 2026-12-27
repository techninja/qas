/**
 * The Toolbar Audio toggle and the Audio_Arm (canvas-first-ui task 32.1;
 * design §26, §35; Req 17.4, 23.1, 33.23–33.26, 42.1–42.7). The toggle
 * moved here from sandboxEventsControls.js.
 *
 * - The toggle is the master enable. On runs inside the click (the user
 *   gesture), creates or resumes the AudioContext, and fades the output in
 *   over the Soft_Start (about 1.5 s); without Web Audio audio stays off.
 *   Off fades the engine to silence, then suspends the context. On stores
 *   `ui.audio.arm` and off clears it (`initAudioIfNeeded`, `stopAudio`;
 *   Req 42.2, 42.5). The Developer_Drawer's `<audio-mixer>` sets levels only.
 * - The Audio_Arm: on a load with `arm` stored, `bindAudioArm` waits for the
 *   first user gesture on the page (`onFirstGesture`, audioArm.js) and starts
 *   audio from it with the Soft_Start (Req 42.3); before it no AudioContext
 *   exists (Req 42.4). The listener is passive, in the capture phase, so that
 *   tap, drag, or key still does what the user meant.
 * - A first gesture on the Audio toggle itself is left to the toggle: its
 *   click starts audio, once, and drops the arm listener, so the toggle
 *   never turns audio on and straight back off.
 * - The live master enable (`SimState.audioEnabled`) and the master mute are
 *   never stored (Req 42.6): a first visit, or a load after an off, starts
 *   off (Req 42.1), and an armed load is silent until its gesture.
 *   `audioArmed()` gives the toggle its armed face (Req 42.7, toolbarAudio.js).
 * @module pages/sandbox/sandboxAudio
 */
import SimState from '#store/SimState.js';
import { onFirstGesture } from '#utils/audioArm.js';
import { loadAudioPrefs } from '#utils/audioPrefs.js';
import { initAudioIfNeeded, stopAudio } from '#utils/audioSynth.js';

/** The Audio toggle's button: a first gesture on it is the toggle's own. */
export const AUDIO_TOGGLE = '[data-toolbar-item="audio"]';

/** The pending first-gesture listener's cancel while armed, else null. */
let cancelArm = /** @type {(() => void) | null} */ (null);

/** True while audio is armed and waits for the first gesture (the toggle's armed face). */
export const audioArmed = () => cancelArm !== null;

/** Start audio from a user gesture, dropping any pending arm listener. */
function startAudio() {
  cancelArm?.();
  cancelArm = null;
  SimState.audioEnabled = initAudioIfNeeded();
}

/** The Toolbar Audio toggle's handler: on (from the click's gesture) or off. */
export function toggleAudio() {
  if (!SimState.audioEnabled) return startAudio();
  SimState.audioEnabled = false;
  void stopAudio();
}

/** Whether `e` reached the Audio toggle. @param {Event} e */
const onToggle = (e) => Boolean(/** @type {Element | null} */ (e.target)?.closest?.(AUDIO_TOGGLE));

/**
 * Arm audio for this load when the stored `ui.audio` record has `arm` set:
 * the first gesture on `target` starts it. Reads the record only; creates
 * no AudioContext, engine, or mixer.
 * @param {EventTarget} [target] - The page's window.
 * @param {import('#utils/uiPersist.js').UiStorage | null} [storage]
 * @returns {boolean} true when it armed
 */
export function bindAudioArm(target = globalThis, storage) {
  if (cancelArm || SimState.audioEnabled || !loadAudioPrefs(storage).arm) return false;
  cancelArm = onFirstGesture(target, startAudio, onToggle);
  return true;
}
