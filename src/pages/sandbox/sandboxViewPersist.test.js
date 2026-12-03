/**
 * Camera and view persistence (`ui.view`, canvas-first-ui design "UI
 * state"): restore on load, write only on change, clamp and sanitise a stored
 * record, and fall back to the defaults on a corrupt one.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { ZOOM_MAX } from '#pages/sandbox/sandboxFieldCamera.js';
import { SLAB_DEFAULT_PM, SLAB_MIN_PM } from '#sim/renderSlab.js';
import { VIEW_DEFAULTS, persistView, restoreView } from '#pages/sandbox/sandboxViewPersist.js';

/** A local-storage stand-in that counts writes. */
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    writes: 0,
    getItem: (k) => m.get(k) ?? null,
    setItem(k, v) {
      this.writes++;
      m.set(k, v);
    },
  };
}
const KEY = 'ui.view';

beforeEach(() => {
  SimState.view = { mode: 'ortho', locality: 1 };
});

test('a stored Camera, view and Focal_Slab are restored, and mirrored into physics-controls', () => {
  const rec = {
    ...{ mode: 'persp', locality: 0.4, zoom: 2.5, panX: -120, panY: 64 },
    ...{ slabDepth: -350, slabThickness: 220 },
  };
  const pc = { viewMode: 'ortho', locality: 1 };
  const doc = /** @type {any} */ ({
    querySelectorAll: (s) => (s === 'physics-controls' ? [pc] : []),
  });
  assert.deepEqual(restoreView({ storage: memStorage({ [KEY]: JSON.stringify(rec) }), doc }), rec);
  assert.deepEqual(SimState.view, rec);
  assert.deepEqual(pc, { viewMode: 'persp', locality: 0.4 });
});

test('only a changed view is written, as { mode, locality, zoom, panX, panY, slabDepth, slabThickness }', () => {
  const s = memStorage();
  restoreView({ storage: s, doc: null });
  assert.deepEqual(SimState.view, { ...VIEW_DEFAULTS });
  assert.deepEqual([VIEW_DEFAULTS.slabDepth, VIEW_DEFAULTS.slabThickness], [0, SLAB_DEFAULT_PM]);
  assert.equal(persistView(s), false, 'unchanged since the restore');
  Object.assign(SimState.view, { zoom: 3, panX: 40 });
  assert.equal(persistView(s), true);
  assert.equal(persistView(s), false);
  SimState.view.slabDepth = 180; // the focal-depth gesture (task 14.2) moves the slab
  assert.equal(persistView(s), true);
  assert.equal(s.writes, 2);
  assert.deepEqual(JSON.parse(s.m.get(KEY)), {
    ...{ mode: 'ortho', locality: 1, zoom: 3, panX: 40, panY: 0 },
    ...{ slabDepth: 180, slabThickness: SLAB_DEFAULT_PM },
  });
});

test('a corrupt or out-of-range record gives defaults and a clamped zoom', () => {
  for (const raw of ['{not json', '[1,2]', JSON.stringify({ mode: 7, zoom: 'x' })]) {
    restoreView({ storage: memStorage({ [KEY]: raw }), doc: null });
    assert.deepEqual(SimState.view, { ...VIEW_DEFAULTS }, raw);
  }
  const bad = { mode: 'iso', locality: 5, zoom: 1e9, panX: 3, slabDepth: 'x', slabThickness: 2 };
  restoreView({ storage: memStorage({ [KEY]: JSON.stringify(bad) }), doc: null });
  assert.deepEqual(SimState.view, {
    ...{ mode: 'ortho', locality: 1, zoom: ZOOM_MAX, panX: 3, panY: 0 },
    ...{ slabDepth: 0, slabThickness: SLAB_MIN_PM },
  });
});
