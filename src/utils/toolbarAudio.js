/**
 * The Toolbar Audio toggle's item and faces (canvas-first-ui task 32.1;
 * Req 33.26, 42.7; design §35), kept beside toolbarItems.js, which is at its
 * 150-line limit. Pure.
 *
 * - Off (a first visit, or a load after an off): `audio-off`, not pressed,
 *   named "Audio".
 * - Armed (the ToolbarView's `audioArmed`, while `audio` is still false):
 *   the stored Audio_Arm waits for the first gesture. The `audio-on` glyph,
 *   dimmed with a badge (`armed`, drawn by app-toolbar-audio.css), not
 *   pressed, named ARMED_LABEL, with the Toolbar_Label ARMED_TEXT. A tap on
 *   the toggle then starts audio, once (sandboxAudio.js).
 * - Sounding (`audio`): `audio-on`, pressed, named "Audio".
 * @module utils/toolbarAudio
 */

/** @typedef {import('./toolbarItems.js').ToolbarItem} ToolbarItem */
/** @typedef {import('./toolbarItems.js').ItemFace} ItemFace */

/** The Audio toggle's item key. */
export const AUDIO_KEY = 'audio';
/** The armed face's accessible name. */
export const ARMED_LABEL = 'Audio armed, starts on your first touch';
/** The armed face's Toolbar_Label. */
export const ARMED_TEXT = 'Armed';

/** @type {Readonly<ToolbarItem>} */
export const AUDIO_ITEM = Object.freeze({
  key: AUDIO_KEY,
  kind: 'toggle',
  icon: 'audio-off',
  label: 'Audio',
  sep: true,
});

/** True when the view shows the armed face. @param {{ audio?: boolean, audioArmed?: boolean }} v */
export const showsArmed = (v) => !v.audio && Boolean(v.audioArmed);

/**
 * The face `f` of the item `key` with the audio state of `v` applied: off,
 * armed, or sounding. Any other key's face is `f` unchanged.
 * @param {ItemFace} f @param {string} key @param {{ audio?: boolean, audioArmed?: boolean }} v
 * @returns {ItemFace}
 */
export function audioFace(f, key, v) {
  if (key !== AUDIO_KEY) return f;
  if (v.audio) return { ...f, icon: 'audio-on', pressed: true };
  if (showsArmed(v))
    return { ...f, icon: 'audio-on', pressed: false, armed: true, label: ARMED_LABEL };
  return { ...f, icon: 'audio-off', pressed: false };
}
