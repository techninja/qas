/**
 * The Fullscreen_Toggle item (task 19.9): shown only with the Fullscreen API,
 * and its face swaps the Lucide `maximize`/`minimize` icon and the accessible
 * name with the fullscreen state, without `aria-pressed`. The Cloud_Mode
 * button (tasks 21.5, 23.5) swaps its icon and name with the Cloud_Mode the
 * same way, over its three modes. The Audio toggle shows its off face on
 * load (task 26.5). The Build items (tasks 30.1, 30.2): Place, Erase, Undo.
 * The Cloud_Mode button is disabled, named with the reason, while no clouds can draw (31.2).
 *
 * **Validates: Requirements 25.1, 25.2, 25.5, 25.6, 30.24, 31.25, 33.26, 37.4, 37.9, 41.2, 41.3**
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
  const all = TOOLBAR_ITEMS.map((i) => i.key).filter((k) => k !== 'panes');
  assert.deepEqual(keys({ ...VIEW, fullscreenSupported: true }), all);
  for (const v of [VIEW, { ...VIEW, fullscreenSupported: false }]) {
    assert.deepEqual(
      keys(v),
      all.filter((k) => k !== 'fullscreen'),
    );
  }
  assert.deepEqual(
    TOOLBAR_ITEMS.filter((i) => i.requires).map((i) => [i.key, i.requires]),
    [
      ['panes', 'panelsClosed'],
      ['fullscreen', 'fullscreenSupported'],
    ],
    'no other item is conditional',
  );
});

test('the Panels_Menu item follows the Hide_All_Toggle and shows only while a panel is closed (task 29.3)', () => {
  const keys = TOOLBAR_ITEMS.map((i) => i.key);
  assert.equal(keys.indexOf('panes'), keys.indexOf('panels') + 1);
  const shown = (/** @type {boolean} */ panelsClosed) =>
    shownItems({ ...VIEW, panelsClosed }).some((i) => i.key === 'panes');
  assert.deepEqual([shown(false), shown(true)], [false, true]);
  const it = ITEM_BY_KEY.panes;
  assert.deepEqual([it.kind, UI_ICONS[it.icon]], ['popover', 'app-window']);
  const face = (/** @type {string} */ popover) => toolbarFace(it, { ...VIEW, popover });
  assert.deepEqual([face('').expanded, face('panes').expanded], [false, true]);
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

test('the Cloud_Mode button is disabled with its reason while no clouds can draw, active otherwise (task 31.2)', () => {
  const it = ITEM_BY_KEY.clouds;
  const why = 'Clouds need WebGPU here: 192 atoms > 64; WebGPU absent: not a secure context (http)';
  const face = (/** @type {string} */ cloudMode, /** @type {string} */ cloudsWhy) =>
    toolbarFace(it, { ...VIEW, cloudMode, cloudsWhy });
  const [com, orb] = [face('combined', why), face('orbitals', why)];
  assert.deepEqual(
    [com.icon, com.label, com.disabled],
    ['clouds-combined', `Cloud mode: Combined, unavailable. ${why}`, true],
  );
  assert.deepEqual([orb.icon, orb.label], ['clouds-orbitals', `Cloud mode: Orbitals, unavailable. ${why}`]); // prettier-ignore
  assert.deepEqual([com.pressed, com.expanded], [undefined, undefined]);
  for (const cloudsWhy of ['', undefined]) {
    const f = toolbarFace(it, { ...VIEW, cloudMode: 'density', cloudsWhy });
    assert.deepEqual([f.label, f.disabled], ['Cloud mode: Density (switch to Combined)', false]);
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
test('the Labels toggle is pressed while the Toolbar_Labels show; Explore and Fit_View follow the Brand_Button (tasks 29.1, 29.2)', () => {
  const it = ITEM_BY_KEY.labels;
  assert.deepEqual([it.kind, it.icon, UI_ICONS[it.icon]], ['toggle', 'labels', 'tag']);
  const face = (/** @type {boolean | undefined} */ labels) => toolbarFace(it, { ...VIEW, labels });
  assert.deepEqual(
    [face(undefined).pressed, face(false).pressed, face(true).pressed],
    [false, false, true],
  );
  assert.equal(face(true).label, 'Toolbar labels', 'the name stays fixed');
  assert.deepEqual(
    TOOLBAR_ITEMS.slice(0, 3).map((i) => [i.key, i.kind, UI_ICONS[i.icon]]),
    [
      ['brand', 'popover', 'chevron-down'],
      ['explore', 'tool', 'mouse-pointer-click'],
      ['fit', 'action', 'scan'],
    ],
  );
  const brand = (/** @type {string} */ popover) =>
    toolbarFace(ITEM_BY_KEY.brand, { ...VIEW, popover });
  assert.deepEqual(
    [brand('').expanded, brand('spawn').expanded, brand('brand').expanded, brand('brand').label],
    [false, false, true, 'About Quantum Atomic Sandbox'],
    'the Brand_Button is expanded while its About_Sheet is open (Req 39.2)',
  );
  const explore = toolbarFace(ITEM_BY_KEY.explore, { ...VIEW, tool: 'explore' });
  assert.deepEqual([explore.pressed, explore.label], [true, 'Explore: tap to select, drag to pan']);
});

test('Erase and Undo follow Place: Erase a pressed Tool, Undo disabled with nothing to undo (task 30.2)', () => {
  const keys = TOOLBAR_ITEMS.map((i) => i.key);
  assert.deepEqual(keys.slice(keys.indexOf('place'), keys.indexOf('place') + 3), [
    'place',
    'erase',
    'undo',
  ]);
  const [erase, undo] = [ITEM_BY_KEY.erase, ITEM_BY_KEY.undo];
  assert.deepEqual(
    [erase.kind, UI_ICONS[erase.icon], undo.kind, UI_ICONS[undo.icon]],
    ['tool', 'eraser', 'action', 'undo-2'],
  );
  const on = toolbarFace(erase, { ...VIEW, tool: 'erase' });
  assert.deepEqual(
    [on.pressed, on.expanded, toolbarFace(erase, VIEW).pressed],
    [true, undefined, false],
  );
  assert.match(on.label, /^Erase atoms: tap an atom/);
  const none = toolbarFace(undo, VIEW);
  const some = toolbarFace(undo, { ...VIEW, canUndo: true });
  assert.deepEqual(
    [none.disabled, none.label],
    [true, 'Undo the last add or erase (nothing to undo)'],
  );
  assert.deepEqual([some.disabled, some.label, some.pressed], [false, undo.label, undefined]);
});

test('the Place_Tool follows the Slingshot: pressed while active, expanded while its palette is open (task 30.1)', () => {
  const keys = TOOLBAR_ITEMS.map((i) => i.key);
  assert.equal(keys.indexOf('place'), keys.indexOf('slingshot') + 1);
  const it = ITEM_BY_KEY.place;
  assert.deepEqual([it.kind, UI_ICONS[it.icon]], ['tool', 'map-pin-plus']);
  const face = (/** @type {string} */ tool, /** @type {string} */ popover) =>
    toolbarFace(it, { ...VIEW, tool, popover });
  assert.deepEqual([face('place', '').pressed, face('place', '').expanded], [true, false]);
  assert.deepEqual([face('place', 'place').expanded, face('hand', 'spawn').pressed], [true, false]);
  assert.equal(toolbarFace(ITEM_BY_KEY.hand, VIEW).expanded, undefined, 'only Place has a palette');
});
