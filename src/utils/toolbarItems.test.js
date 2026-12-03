/**
 * The Fullscreen_Toggle item (task 19.9): shown only with the Fullscreen API,
 * and its face swaps the Lucide `maximize`/`minimize` icon and the accessible
 * name with the fullscreen state, without `aria-pressed`. The Cloud_Mode
 * button (task 21.5) swaps its icon and name with the Cloud_Mode the same way.
 *
 * **Validates: Requirements 25.1, 25.2, 25.5, 25.6, 30.24**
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
    assert.deepEqual(keys(v), all.filter((k) => k !== 'fullscreen'));
  }
  assert.deepEqual(
    TOOLBAR_ITEMS.filter((i) => i.requires).map((i) => i.key),
    ['fullscreen'],
    'no other item is conditional',
  );
});

test('the Cloud_Mode button face follows the mode: the atom glyph for Orbitals, blend for Density (task 21.5)', () => {
  const it = ITEM_BY_KEY.clouds;
  assert.equal(it.kind, 'action');
  const orb = toolbarFace(it, { ...VIEW, cloudMode: 'orbitals' });
  const den = toolbarFace(it, { ...VIEW, cloudMode: 'density' });
  assert.deepEqual([orb.icon, orb.label, den.icon, den.label], [
    'clouds-orbitals',
    'Cloud mode: Orbitals (switch to Density)',
    'clouds-density',
    'Cloud mode: Density (switch to Orbitals)',
  ]);
  assert.deepEqual([UI_ICONS[orb.icon], UI_ICONS[den.icon]], ['atom', 'blend']);
  assert.deepEqual(toolbarFace(it, VIEW), orb, 'Orbitals, the default, without a cloudMode');
  for (const f of [orb, den]) {
    assert.deepEqual([f.pressed, f.expanded, f.disabled], [undefined, undefined, false]);
  }
});

test('the Fullscreen_Toggle face: maximize and "Enter fullscreen", minimize and "Exit fullscreen"', () => {
  const it = ITEM_BY_KEY.fullscreen;
  const off = toolbarFace(it, { ...VIEW, fullscreen: false });
  const on = toolbarFace(it, { ...VIEW, fullscreen: true });
  assert.deepEqual([off.icon, off.label, on.icon, on.label], [
    'fullscreen-enter',
    'Enter fullscreen',
    'fullscreen-exit',
    'Exit fullscreen',
  ]);
  assert.deepEqual([UI_ICONS[off.icon], UI_ICONS[on.icon]], ['maximize', 'minimize']);
  assert.deepEqual(toolbarFace(it, VIEW), off, 'not in fullscreen by default');
  for (const f of [off, on]) {
    assert.deepEqual([f.pressed, f.expanded, f.disabled], [undefined, undefined, false]);
  }
});
