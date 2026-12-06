/**
 * The Fullscreen_Toggle item (task 19.9): shown only with the Fullscreen API,
 * and its face swaps the Lucide `maximize`/`minimize` icon and the accessible
 * name with the fullscreen state, without `aria-pressed`. The Cloud_Mode
 * button (tasks 21.5, 23.5) swaps its icon and name with the Cloud_Mode the
 * same way, over its three modes. The Audio toggle shows its off face on
 * load (task 26.5).
 *
 * **Validates: Requirements 25.1, 25.2, 25.5, 25.6, 30.24, 31.25, 33.26**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEM_BY_KEY, TOOLBAR_ITEMS, shownItems, toolbarFace } from './toolbarItems.js';
import { UI_ICONS } from './uiIcons.js';

const VIEW = {
  tool: 'tweezer',
  audio: false,
  paused: false,
  autohide: false,
  popover: '',
  drawerOpen: false,
};

test('shownItems omits the Fullscreen_Toggle unless fullscreenSupported is true', () => {
  const keys = (/** @type {any} */ v) => shownItems(v).map((i) => i.key);
  const all = TOOLBAR_ITEMS.map((i) => i.key);
  assert.deepEqual(keys({ ...VIEW, fullscreenSupported: true }), all);
  for (const v of [VIEW, { ...VIEW, fullscreenSupported: false }]) {
    assert.deepEqual(
      keys(v),
      all.filter((k) => k !== 'fullscreen'),
    );
  }
  assert.deepEqual(
    TOOLBAR_ITEMS.filter((i) => i.requires).map((i) => i.key),
    ['fullscreen'],
    'no other item is conditional',
  );
});

test('the Cloud_Mode button face follows the mode: layers-2 for Combined, atom for Orbitals, blend for Density (tasks 21.5, 23.5)', () => {
  const it = ITEM_BY_KEY.clouds;
  assert.equal(it.kind, 'action');
  const [com, orb, den] = ['combined', 'orbitals', 'density'].map((cloudMode) =>
    toolbarFace(it, { ...VIEW, cloudMode }),
  );
  assert.deepEqual(
    [com, orb, den].map((f) => [f.icon, f.label]),
    [
      ['clouds-combined', 'Cloud mode: Combined (switch to Orbitals)'],
      ['clouds-orbitals', 'Cloud mode: Orbitals (switch to Density)'],
      ['clouds-density', 'Cloud mode: Density (switch to Combined)'],
    ],
  );
  assert.deepEqual(
    [com, orb, den].map((f) => UI_ICONS[f.icon]),
    ['layers-2', 'atom', 'blend'],
  );
  assert.notEqual(UI_ICONS[com.icon], UI_ICONS['focal-depth'], 'not the focal-depth glyph');
  assert.deepEqual(toolbarFace(it, VIEW), com, 'Combined, the default, without a cloudMode');
  assert.deepEqual(toolbarFace(it, { ...VIEW, cloudMode: 'blobs' }), com, 'or an unknown one');
  assert.deepEqual([it.icon, it.label], [com.icon, com.label]);
  for (const f of [com, orb, den]) {
    assert.deepEqual([f.pressed, f.expanded, f.disabled], [undefined, undefined, false]);
  }
});

test('the Audio toggle shows its off face on load and its on face only while audio is on', () => {
  const it = ITEM_BY_KEY.audio;
  assert.deepEqual([it.kind, it.icon], ['toggle', 'audio-off'], 'the static face is off');
  const face = (/** @type {object} */ v) => {
    const f = toolbarFace(it, /** @type {any} */ ({ ...VIEW, ...v }));
    return [f.icon, f.pressed, f.label];
  };
  assert.deepEqual(face({}), ['audio-off', false, 'Audio'], 'the load view: audio off');
  assert.deepEqual(face({ audio: undefined }), ['audio-off', false, 'Audio'], 'no flag yet');
  assert.deepEqual(face({ audio: true }), ['audio-on', true, 'Audio']);
});

test('the Fullscreen_Toggle face: maximize and "Enter fullscreen", minimize and "Exit fullscreen"', () => {
  const it = ITEM_BY_KEY.fullscreen;
  const off = toolbarFace(it, { ...VIEW, fullscreen: false });
  const on = toolbarFace(it, { ...VIEW, fullscreen: true });
  assert.deepEqual(
    [off.icon, off.label, on.icon, on.label],
    ['fullscreen-enter', 'Enter fullscreen', 'fullscreen-exit', 'Exit fullscreen'],
  );
  assert.deepEqual([UI_ICONS[off.icon], UI_ICONS[on.icon]], ['maximize', 'minimize']);
  assert.deepEqual(toolbarFace(it, VIEW), off, 'not in fullscreen by default');
  for (const f of [off, on]) {
    assert.deepEqual([f.pressed, f.expanded, f.disabled], [undefined, undefined, false]);
  }
});
