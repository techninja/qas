/**
 * Toolbar state helpers (task 9.2): the `ui.toolbar` record round-trip and
 * its typed fallback, docked placement and clamping, the reveal zone, tap
 * detection, and roving-focus keys; and the Default_Tools list.
 *
 * **Validates: Requirements 2.1, 2.2, 2.4, 2.6, 4.1, 4.4, 16.1, 17.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DOCKED_X,
  TOOLBAR_DEFAULTS,
  TOOLBAR_KEY,
  inRevealZone,
  isDocked,
  isTap,
  loadLabels,
  loadToolbar,
  placeToolbar,
  roveIndex,
  saveToolbar,
} from './toolbarState.js';
import { ITEM_BY_KEY, TOOLBAR_BUTTONS, TOOLBAR_ITEMS, toolbarFace } from './toolbarItems.js';
import { UI_ICONS } from './uiIcons.js';
import { DEFAULT_TOOL, TOOL_IDS } from '#sim/trapTool.js';

/** In-memory Web Storage. */
function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

/** Run `fn` with console.warn silenced; returns its result. @param {() => any} fn */
function quiet(fn) {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = warn;
  }
}

test('first load is docked at the top edge with autohide on', () => {
  const s = memoryStorage();
  assert.deepEqual(loadToolbar(undefined, s), { x: DOCKED_X, y: 8, autohide: true });
  assert.deepEqual(TOOLBAR_DEFAULTS, { x: -1, y: 8, autohide: true });
  assert.ok(isDocked(DOCKED_X) && isDocked(NaN) && !isDocked(0));
});

test('ui.toolbar round-trips position and autohide', () => {
  const s = memoryStorage();
  assert.equal(saveToolbar({ x: 120, y: 40, autohide: false, extra: 1 }, s), true);
  assert.equal(s.map.get(`ui.${TOOLBAR_KEY}`), '{"x":120,"y":40,"autohide":false}');
  assert.deepEqual(loadToolbar(undefined, s), { x: 120, y: 40, autohide: false });
});

test('corrupt or wrong-typed fields fall back one by one to the defaults', () => {
  const s = memoryStorage();
  s.map.set('ui.toolbar', '{"x":"left","y":30,"autohide":"yes"}');
  assert.deepEqual(
    quiet(() => loadToolbar(undefined, s)),
    { x: DOCKED_X, y: 30, autohide: true },
  );
  s.map.set('ui.toolbar', 'not json');
  assert.deepEqual(
    quiet(() => loadToolbar(undefined, s)),
    { ...TOOLBAR_DEFAULTS },
  );
  assert.deepEqual(
    quiet(() => loadToolbar({ x: 5, y: 6, autohide: false }, null)),
    { x: 5, y: 6, autohide: false },
  );
});

test('placeToolbar clamps inside the bounds and keeps a docked bar docked', () => {
  const size = { width: 300, height: 50 };
  const bounds = { width: 800, height: 600 };
  assert.deepEqual(placeToolbar(900, 700, size, bounds), { x: 500, y: 550 });
  assert.deepEqual(placeToolbar(40, -20, size, bounds), { x: 40, y: 0 });
  assert.deepEqual(placeToolbar(DOCKED_X, 900, size, bounds), { x: DOCKED_X, y: 550 });
  assert.deepEqual(placeToolbar(50, 10, { width: 900, height: 50 }, bounds), { x: 0, y: 10 });
});

test('the reveal zone is near the bar or near the top edge', () => {
  const bar = { left: 300, top: 8, right: 500, bottom: 56 };
  const mount = { left: 0, top: 0, right: 800, bottom: 600 };
  assert.equal(inRevealZone({ x: 400, y: 90 }, bar, mount, 48), true);
  assert.equal(inRevealZone({ x: 10, y: 20 }, bar, mount, 48), true);
  assert.equal(inRevealZone({ x: 10, y: 300 }, bar, mount, 48), false);
  assert.equal(inRevealZone({ x: 400, y: 200 }, bar, mount, 48), false);
});

test('isTap accepts small moves only', () => {
  assert.equal(isTap({ x: 0, y: 0 }, { x: 6, y: 8 }), true);
  assert.equal(isTap({ x: 0, y: 0 }, { x: 9, y: 9 }), false);
});

test('roveIndex wraps on the arrow keys and jumps on Home and End', () => {
  assert.equal(roveIndex(0, 'ArrowRight', 4), 1);
  assert.equal(roveIndex(3, 'ArrowRight', 4), 0);
  assert.equal(roveIndex(0, 'ArrowLeft', 4), 3);
  assert.equal(roveIndex(1, 'ArrowUp', 4), 0);
  assert.equal(roveIndex(2, 'Home', 4), 0);
  assert.equal(roveIndex(0, 'End', 4), 3);
  assert.equal(roveIndex(0, 'Enter', 4), -1);
  assert.equal(roveIndex(0, 'ArrowRight', 0), -1);
});

test('the Default_Tools are all present, named, and drawn from the Icon_Set', () => {
  const keys = TOOLBAR_ITEMS.map((i) => i.key);
  for (const k of [
    'tweezer',
    'afm',
    'slingshot',
    'lab',
    'spawn',
    'hot',
    'cold',
    'spark',
    'reset',
    'clear',
    'audio',
    'pause',
    'step',
    'developer',
    'panels',
  ]) {
    assert.ok(keys.includes(k), k);
  }
  assert.equal(new Set(keys).size, keys.length);
  // Every Tool has a button, the Force_Hand included (task 19.17), in registry order.
  assert.deepEqual(
    TOOLBAR_ITEMS.filter((i) => i.kind === 'tool').map((i) => i.key),
    TOOL_IDS,
  );
  assert.match(ITEM_BY_KEY.hand.label, /sandbox force, not a real instrument/, 'Req 27.1');
  assert.equal(ITEM_BY_KEY.slingshot.kind, 'tool');
  assert.deepEqual(TOOLBAR_BUTTONS, TOOLBAR_ITEMS, 'every item is a button');
  const view = {
    tool: DEFAULT_TOOL,
    audio: false,
    paused: false,
    autohide: true,
    popover: '',
    drawerOpen: false,
  };
  for (const it of TOOLBAR_ITEMS) {
    assert.ok(it.label.trim(), it.key);
    const on = { ...view, audio: true, paused: true, autohide: false, panelsHidden: true };
    for (const v of [view, on]) {
      assert.ok(Object.hasOwn(UI_ICONS, toolbarFace(it, v).icon), `${it.key} icon`);
    }
  }
});

test('toolbarFace marks the active Tool and reflects toggle, popover, and pause state', () => {
  const v = {
    tool: 'tweezer',
    audio: false,
    paused: false,
    autohide: true,
    popover: '',
    drawerOpen: false,
  };
  const face = (k, over = {}) => toolbarFace(ITEM_BY_KEY[k], { ...v, ...over });
  assert.deepEqual([face('tweezer').pressed, face('afm').pressed], [true, false]);
  assert.deepEqual(
    [face('slingshot').pressed, face('slingshot', { tool: 'slingshot' }).pressed],
    [false, true],
  );
  assert.deepEqual(
    [face('afm', { tool: 'afm' }).pressed, face('tweezer', { tool: 'afm' }).pressed],
    [true, false],
  );
  assert.deepEqual([face('audio').pressed, face('audio').icon], [false, 'audio-off']);
  assert.deepEqual(
    [face('audio', { audio: true }).pressed, face('audio', { audio: true }).icon],
    [true, 'audio-on'],
  );
  assert.deepEqual([face('pause').label, face('pause').icon], ['Pause', 'pause']);
  assert.deepEqual(
    [face('pause', { paused: true }).label, face('pause', { paused: true }).icon],
    ['Play', 'play'],
  );
  assert.deepEqual([face('step').disabled, face('step', { paused: true }).disabled], [true, false]);
  assert.deepEqual(
    [face('spawn').expanded, face('spawn', { popover: 'spawn' }).expanded],
    [false, true],
  );
  assert.deepEqual(
    [face('developer').expanded, face('developer', { drawerOpen: true }).expanded],
    [false, true],
  );
  assert.equal(face('lab').pressed, undefined);
  assert.equal(face('lab').expanded, undefined);
  assert.deepEqual(
    [face('autohide').pressed, face('autohide', { autohide: false }).icon],
    [true, 'autohide-off'],
  );
  // Hide_All_Toggle: pressed while the panels are hidden (Req 3.14–3.16).
  assert.deepEqual([face('panels').pressed, face('panels').icon], [false, 'panels-shown']);
  assert.deepEqual(
    [face('panels', { panelsHidden: true }).pressed, face('panels', { panelsHidden: true }).icon],
    [true, 'panels-hidden'],
  );
});
test('ui.toolbar keeps a set Toolbar_Labels setting and reads it back (task 29.1, Req 38.2)', () => {
  const s = memoryStorage();
  assert.equal(loadLabels(s), null, 'unset on first load');
  saveToolbar({ x: 1, y: 2, autohide: true, labels: null }, s);
  assert.equal(s.map.get('ui.toolbar'), '{"x":1,"y":2,"autohide":true}', 'null is left out');
  assert.equal(loadLabels(s), null);
  saveToolbar({ x: 1, y: 2, autohide: true, labels: false }, s);
  assert.equal(s.map.get('ui.toolbar'), '{"x":1,"y":2,"autohide":true,"labels":false}');
  assert.deepEqual(
    [loadLabels(s), loadToolbar(undefined, s)],
    [false, { x: 1, y: 2, autohide: true }],
  );
  saveToolbar({ x: 1, y: 2, autohide: true, labels: true }, s);
  assert.equal(loadLabels(s), true);
  s.map.set('ui.toolbar', '{"x":1,"y":2,"autohide":true,"labels":"yes"}');
  assert.equal(loadLabels(s), null, 'a wrong-typed setting counts as unset');
  s.map.set('ui.toolbar', 'null');
  assert.equal(loadLabels(s), null);
  s.map.set('ui.toolbar', 'not json');
  assert.equal(
    quiet(() => loadLabels(s)),
    null,
  );
});
