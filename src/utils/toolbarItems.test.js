/**
 * The Fullscreen_Toggle item (task 19.9): shown only with the Fullscreen API,
 * and its face swaps the Lucide `maximize`/`minimize` icon and the accessible
 * name with the fullscreen state, without `aria-pressed`.
 *
 * **Validates: Requirements 25.1, 25.2, 25.5, 25.6**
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
