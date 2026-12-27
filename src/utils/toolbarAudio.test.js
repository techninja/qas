/**
 * The Toolbar Audio toggle's three faces (task 32.1, toolbarAudio.js) through
 * `toolbarFace` and `itemText`: off on a first visit (Req 42.1, 33.26), the
 * armed face while the stored Audio_Arm waits for the first gesture (the
 * audio-on glyph dimmed with a badge, not pressed, named "Audio armed,
 * starts on your first touch", labelled "Armed"; Req 42.7), and the sounding
 * face once audio starts, whatever the arm flag then says.
 *
 * **Validates: Requirements 42.1, 42.7**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEM_BY_KEY, toolbarFace } from './toolbarItems.js';
import { itemText } from './toolbarText.js';
import { ARMED_LABEL, ARMED_TEXT, AUDIO_ITEM, audioFace } from './toolbarAudio.js';
import { UI_ICONS } from './uiIcons.js';

const VIEW = {
  tool: 'tweezer',
  audio: false,
  paused: false,
  autohide: false,
  popover: '',
  drawerOpen: false,
};
/** The audio face in view `v`: icon, pressed, name, armed, Toolbar_Label. @param {object} v */
const face = (v) => {
  const view = /** @type {any} */ ({ ...VIEW, ...v });
  const f = toolbarFace(ITEM_BY_KEY.audio, view);
  return [f.icon, f.pressed, f.label, Boolean(f.armed), itemText('audio', view)];
};

test('off, armed, and sounding faces', () => {
  assert.equal(ITEM_BY_KEY.audio, AUDIO_ITEM);
  assert.deepEqual(face({}), ['audio-off', false, 'Audio', false, 'Audio'], 'a first visit: off');
  assert.deepEqual(face({ audioArmed: true }), ['audio-on', false, ARMED_LABEL, true, ARMED_TEXT]);
  assert.equal(ARMED_LABEL, 'Audio armed, starts on your first touch');
  assert.ok(ARMED_TEXT.length <= 8, 'the Toolbar_Label keeps the 8-letter rule');
  const sounding = ['audio-on', true, 'Audio', false, 'Audio'];
  assert.deepEqual(face({ audio: true }), sounding);
  assert.deepEqual(face({ audio: true, audioArmed: true }), sounding, 'started: sounding wins');
  for (const icon of ['audio-on', 'audio-off']) assert.ok(Object.hasOwn(UI_ICONS, icon), icon);
});

test('audioFace leaves every other item unchanged', () => {
  const f = { icon: 'pause', label: 'Pause', disabled: false };
  assert.equal(audioFace(f, 'pause', { audio: true, audioArmed: true }), f);
  assert.equal(itemText('pause', /** @type {any} */ ({ audioArmed: true })), 'Pause');
});
