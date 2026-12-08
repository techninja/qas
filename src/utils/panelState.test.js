/**
 * panelState: the Panel_State cycle (Req 3.1, 3.2), the migration of the
 * retired states (3.13), the dock side and slots (3.8, 3.9), position
 * clamping (3.5), the `ui.panel.<id>` persistence round trip (3.6), and the
 * closed flag and direct transitions (task 29.3; Req 40.3, 40.4, 40.5).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PANEL_STATES,
  REOPEN_STATE,
  clampPanelPos,
  directTargets,
  dockSide,
  dockSlots,
  loadPanel,
  migratePanelState,
  nextPanelState,
  savePanel,
} from '#utils/panelState.js';

/** In-memory Web Storage (Node has no `localStorage` without a flag). */
function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
  };
}

/** Run `fn` with console.warn silenced (uiPersist warns on fallbacks). */
function quiet(fn) {
  const orig = console.warn;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = orig;
  }
}

test('there are exactly three Panel_States', () => {
  assert.deepEqual([...PANEL_STATES], ['bar', 'window', 'docked']);
  assert.ok(Object.isFrozen(PANEL_STATES));
});

test('nextPanelState cycles bar → window → docked → bar', () => {
  assert.equal(nextPanelState('bar'), 'window');
  assert.equal(nextPanelState('window'), 'docked');
  assert.equal(nextPanelState('docked'), 'bar');
  for (const s of PANEL_STATES) {
    assert.equal(nextPanelState(nextPanelState(nextPanelState(s))), s, `3 advances from ${s}`);
  }
});

test('the retired states migrate, idempotently, and unknown ones fall back', () => {
  assert.equal(migratePanelState('collapsed'), 'bar');
  assert.equal(migratePanelState('tall'), 'window');
  for (const s of [...PANEL_STATES, 'collapsed', 'tall', 'huge', undefined]) {
    const once = migratePanelState(s);
    assert.ok(PANEL_STATES.includes(once), `${s} → ${once}`);
    assert.equal(migratePanelState(once), once, `idempotent for ${s}`);
  }
  for (const s of [undefined, null, '', 'huge', 3, 'toString'])
    assert.equal(migratePanelState(s), 'bar');
  assert.equal(migratePanelState('huge', 'docked'), 'docked');
  // nextPanelState migrates first: a stored `tall` advances as `window`.
  assert.deepEqual(['collapsed', 'tall', 'huge'].map(nextPanelState), [
    'window',
    'docked',
    'window',
  ]);
});

test('a panel docks to the nearer edge, and docked panels share the height', () => {
  assert.deepEqual(
    [dockSide(100, 1024), dockSide(700, 1024), dockSide(512, 1024)],
    ['left', 'right', 'right'],
  );
  assert.deepEqual(dockSlots(1, 66, 668), [{ top: 66, height: 602 }]);
  assert.deepEqual(dockSlots(2, 66, 668), [
    { top: 66, height: 301 },
    { top: 367, height: 301 },
  ]);
  assert.deepEqual(dockSlots(1, 0, 500), [{ top: 0, height: 500 }]);
  // The last slot takes the rounding remainder, so the column ends at the layer bottom.
  assert.deepEqual(dockSlots(2, 66, 669), [
    { top: 66, height: 301 },
    { top: 367, height: 302 },
  ]);
});

test('clampPanelPos keeps the panel inside its container', () => {
  const size = { width: 100, height: 50 };
  const bounds = { width: 600, height: 400 };
  assert.deepEqual(clampPanelPos(40, 60, size, bounds), { x: 40, y: 60 });
  assert.deepEqual(clampPanelPos(-30, -5, size, bounds), { x: 0, y: 0 });
  assert.deepEqual(clampPanelPos(900, 900, size, bounds), { x: 500, y: 350 });
  assert.deepEqual(clampPanelPos(12.6, NaN, size, bounds), { x: 13, y: 0 });
  // A panel wider or taller than the container pins to the top-left edge.
  assert.deepEqual(clampPanelPos(80, 80, { width: 700, height: 500 }, bounds), { x: 0, y: 0 });
});

test('state, position, dock side, and window height round-trip through ui.panel.<id>', () => {
  const s = memoryStorage();
  const defaults = { state: 'bar', x: 8, y: 8 };
  const rec = (state, x, y, dock = 'right', h = 0) => ({ state, x, y, dock, h, closed: false });
  assert.deepEqual(loadPanel('inspector', defaults, s), rec('bar', 8, 8));
  const saved = { state: 'docked', x: 120, y: 64, dock: 'left', h: 240, extra: 1 };
  assert.equal(savePanel('inspector', saved, s), true);
  assert.equal(
    s.map.get('ui.panel.inspector'),
    '{"state":"docked","x":120,"y":64,"dock":"left","h":240}',
  );
  assert.deepEqual(loadPanel('inspector', defaults, s), rec('docked', 120, 64, 'left', 240));
  // Records are per panel id.
  assert.deepEqual(loadPanel('species', { state: 'window', x: 0, y: 0 }, s), rec('window', 0, 0));
});

test('a retired record restores as bar or window and keeps its position', () => {
  const s = memoryStorage();
  s.setItem('ui.panel.a', '{"state":"collapsed","x":30,"y":40}');
  s.setItem('ui.panel.b', '{"state":"tall","x":300,"y":12}');
  assert.deepEqual(loadPanel('a', { state: 'window', x: 0, y: 0 }, s), {
    state: 'bar',
    x: 30,
    y: 40,
    dock: 'right',
    h: 0,
    closed: false,
  });
  const b = loadPanel('b', { state: 'bar', x: 0, y: 0 }, s);
  assert.deepEqual([b.state, b.x, b.y], ['window', 300, 12]);
  savePanel('b', b, s);
  assert.equal(s.map.get('ui.panel.b'), '{"state":"window","x":300,"y":12,"dock":"right","h":0}');
});

test('corrupt or unknown records fall back to the defaults', () => {
  const s = memoryStorage();
  const defaults = { state: 'window', x: 4, y: 6 };
  s.setItem('ui.panel.dev', '{"state":"huge","x":30,"y":"far","dock":"up","h":-5}');
  assert.deepEqual(
    quiet(() => loadPanel('dev', defaults, s)),
    { state: 'window', x: 30, y: 6, dock: 'right', h: 0, closed: false },
  );
  s.setItem('ui.panel.dev', '{not json');
  assert.deepEqual(
    quiet(() => loadPanel('dev', defaults, s)),
    { ...defaults, dock: 'right', h: 0, closed: false },
  );
  assert.deepEqual(
    quiet(() => loadPanel('dev', { state: 'nope', x: 1, y: 2 }, null)),
    { state: 'bar', x: 1, y: 2, dock: 'right', h: 0, closed: false },
  );
  assert.equal(
    quiet(() => savePanel('dev', { state: 'window', x: 0, y: 0 }, null)),
    false,
  );
});

test('the closed flag round-trips, is written only while set, and reopens to window (task 29.3)', () => {
  const s = memoryStorage();
  const defaults = { state: 'bar', x: 8, y: 8 };
  savePanel('energy', { state: 'docked', x: 8, y: 9, dock: 'left', h: 0, closed: true }, s);
  assert.equal(
    s.map.get('ui.panel.energy'),
    '{"state":"docked","x":8,"y":9,"dock":"left","h":0,"closed":true}',
  );
  assert.equal(
    loadPanel('energy', defaults, s).closed,
    true,
    'a closed panel stays closed on reload',
  );
  savePanel('energy', { state: REOPEN_STATE, x: 8, y: 9, closed: false }, s);
  assert.equal(s.map.get('ui.panel.energy'), '{"state":"window","x":8,"y":9,"dock":"right","h":0}');
  assert.equal(loadPanel('energy', defaults, s).closed, false);
  s.setItem('ui.panel.energy', '{"state":"bar","x":1,"y":2,"closed":"yes"}');
  assert.equal(loadPanel('energy', defaults, s).closed, false, 'only a stored true closes');
});

test('the direct transitions are every other Panel_State, in cycle order (Req 40.2, 40.3)', () => {
  assert.deepEqual(PANEL_STATES.map(directTargets), [
    ['window', 'docked'],
    ['bar', 'docked'],
    ['bar', 'window'],
  ]);
  assert.deepEqual(
    [directTargets('tall'), directTargets('nope')],
    [
      ['bar', 'docked'],
      ['window', 'docked'],
    ],
  );
  assert.equal(REOPEN_STATE, 'window');
});
