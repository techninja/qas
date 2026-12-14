/**
 * Camera and view persistence (`ui.view`, canvas-first-ui design "UI
 * state"): restore on load, write only on change, clamp and sanitise a stored
 * record, and fall back to the defaults on a corrupt one; the Cloud_Mode
 * (tasks 21.5 and 23.5) round-trips, a record stored before task 23.5 keeps
 * its Orbitals or Density, and an absent or unknown one restores as
 * Combined, the default; the Lobe_Style (task 25.1) round-trips the same way,
 * an absent or unknown one restoring as Faithful.
 * **Validates: Requirements 31.21, 31.22, 31.23** (design Property 22)
 * **Validates: Requirements 32.11, 32.12** (design Property 25)
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import SimState from '#store/SimState.js';
import { ZOOM_MAX } from '#pages/sandbox/sandboxFieldCamera.js';
import { SLAB_DEFAULT_PM, SLAB_MIN_PM } from '#sim/renderSlab.js';
import { CLOUD_MODES, DEFAULT_CLOUD_MODE } from '#sim/splat/splatCloudMode.js';
import { DEFAULT_LOBE_STYLE, LOBE_STYLES, lobeStyleOf } from '#sim/splat/splatLobeStyle.js';
import {
  VIEW_DEFAULTS,
  persistView,
  restoreView,
  viewRecord,
} from '#pages/sandbox/sandboxViewPersist.js';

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

test('a stored Camera, view, Focal_Slab, Cloud_Mode and Lobe_Style are restored, and mirrored into physics-controls', () => {
  const rec = {
    ...{ mode: 'persp', locality: 0.4, zoom: 2.5, panX: -120, panY: 64 },
    ...{ slabDepth: -350, slabThickness: 220, cloudMode: 'density', lobeStyle: 'textbook' },
    cloudChamber: true, // the Cloud_Chamber_View (subatomic task 3.28)
    ...{ photonRays: false, raySquiggle: true }, // the Photon_Ray options (task 3.29)
  };
  const pc = { viewMode: 'ortho', locality: 1 };
  const doc = /** @type {any} */ ({
    querySelectorAll: (s) => (s === 'physics-controls' ? [pc] : []),
  });
  assert.deepEqual(restoreView({ storage: memStorage({ [KEY]: JSON.stringify(rec) }), doc }), rec);
  assert.deepEqual(SimState.view, rec);
  assert.deepEqual(pc, { viewMode: 'persp', locality: 0.4 });
});

test('only a changed view is written, as { mode, locality, zoom, panX, panY, slabDepth, slabThickness, cloudMode, lobeStyle }', () => {
  const s = memStorage();
  restoreView({ storage: s, doc: null });
  assert.deepEqual(SimState.view, { ...VIEW_DEFAULTS });
  assert.deepEqual([VIEW_DEFAULTS.slabDepth, VIEW_DEFAULTS.slabThickness], [0, SLAB_DEFAULT_PM]);
  assert.equal(VIEW_DEFAULTS.cloudMode, 'combined', 'Combined is the default Cloud_Mode');
  assert.equal(persistView(s), false, 'unchanged since the restore');
  Object.assign(SimState.view, { zoom: 3, panX: 40 });
  assert.equal(persistView(s), true);
  assert.equal(persistView(s), false);
  SimState.view.slabDepth = 180; // the focal-depth gesture (task 14.2) moves the slab
  assert.equal(persistView(s), true);
  assert.equal(s.writes, 2);
  assert.deepEqual(JSON.parse(s.m.get(KEY)), {
    ...{ mode: 'ortho', locality: 1, zoom: 3, panX: 40, panY: 0 },
    ...{ slabDepth: 180, slabThickness: SLAB_DEFAULT_PM, cloudMode: 'combined' },
    ...{ lobeStyle: 'faithful', cloudChamber: false, photonRays: true, raySquiggle: false },
  });
});

test('the Photon_Ray options round-trip: rays on unless stored false, the wave off unless stored true', () => {
  const s = memStorage();
  restoreView({ storage: s, doc: null });
  assert.deepEqual([VIEW_DEFAULTS.photonRays, VIEW_DEFAULTS.raySquiggle], [true, false]);
  Object.assign(SimState.view, { photonRays: false, raySquiggle: true }); // the source palette's toggles
  assert.equal(persistView(s), true);
  SimState.view = { mode: 'ortho', locality: 1 }; // a reload
  const rec = restoreView({ storage: s, doc: null });
  assert.deepEqual([rec.photonRays, rec.raySquiggle], [false, true]);
  for (const v of ['false', 0, null, 'true', 1]) {
    const raw = JSON.stringify({ ...VIEW_DEFAULTS, photonRays: v, raySquiggle: v });
    const r = restoreView({ storage: memStorage({ [KEY]: raw }), doc: null });
    assert.deepEqual([r.photonRays, r.raySquiggle], [true, false], JSON.stringify(v));
  }
});

test('the Cloud_Chamber_View round-trips through ui.view; only a stored true restores it on', () => {
  const s = memStorage();
  restoreView({ storage: s, doc: null });
  assert.equal(VIEW_DEFAULTS.cloudChamber, false, 'off is the default');
  SimState.view.cloudChamber = true; // the Radiation context's toggle (sandboxCloudChamber.js)
  assert.equal(persistView(s), true);
  assert.equal(JSON.parse(s.m.get(KEY)).cloudChamber, true);
  SimState.view = { mode: 'ortho', locality: 1 }; // a reload
  assert.equal(restoreView({ storage: s, doc: null }).cloudChamber, true);
  for (const v of ['true', 1, null, undefined, {}]) {
    const raw = JSON.stringify({ ...VIEW_DEFAULTS, zoom: 2, cloudChamber: v });
    const rec = restoreView({ storage: memStorage({ [KEY]: raw }), doc: null });
    assert.deepEqual([rec.cloudChamber, rec.zoom], [false, 2], JSON.stringify(v));
  }
});

test('the Cloud_Mode round-trips through ui.view: a switch is written once and restored on reload', () => {
  const s = memStorage();
  restoreView({ storage: s, doc: null });
  SimState.view.cloudMode = 'density'; // the Cloud_Mode switch (sandboxCloudMode.js)
  assert.equal(persistView(s), true);
  assert.equal(persistView(s), false);
  assert.equal(JSON.parse(s.m.get(KEY)).cloudMode, 'density');
  SimState.view = { mode: 'ortho', locality: 1 }; // a reload
  assert.equal(restoreView({ storage: s, doc: null }).cloudMode, 'density');
  assert.equal(SimState.view.cloudMode, 'density');
  SimState.view.cloudMode = 'orbitals';
  assert.equal(persistView(s), true);
  SimState.view = { mode: 'ortho', locality: 1 };
  assert.equal(restoreView({ storage: s, doc: null }).cloudMode, 'orbitals');
});

test('an unknown or wrong-typed Cloud_Mode restores as the default', () => {
  for (const cloudMode of ['blobs', '', 'ORBITALS', 7, null, ['density'], { mode: 'density' }]) {
    const raw = JSON.stringify({ ...VIEW_DEFAULTS, zoom: 2, cloudMode });
    const rec = restoreView({ storage: memStorage({ [KEY]: raw }), doc: null });
    assert.equal(rec.cloudMode, DEFAULT_CLOUD_MODE, JSON.stringify(cloudMode));
    assert.equal(rec.zoom, 2, 'the rest of the record is kept');
  }
  assert.equal(viewRecord({ cloudMode: 'density' }).cloudMode, 'density');
  assert.equal(viewRecord({ cloudMode: 'nonsense' }).cloudMode, DEFAULT_CLOUD_MODE);
  assert.equal(viewRecord(null).cloudMode, DEFAULT_CLOUD_MODE);
  assert.equal(DEFAULT_CLOUD_MODE, 'combined');
});

test('a record stored before Combined_Mode keeps its mode; one without a mode, or none, gets Combined', () => {
  const old = { mode: 'ortho', locality: 1, zoom: 1.5, panX: 0, panY: 0, slabDepth: 0, slabThickness: SLAB_DEFAULT_PM }; // prettier-ignore
  for (const m of ['orbitals', 'density']) {
    const raw = JSON.stringify({ ...old, cloudMode: m });
    assert.equal(restoreView({ storage: memStorage({ [KEY]: raw }), doc: null }).cloudMode, m);
  }
  const noMode = restoreView({ storage: memStorage({ [KEY]: JSON.stringify(old) }), doc: null });
  assert.deepEqual([noMode.cloudMode, noMode.zoom], ['combined', 1.5]);
  assert.equal(
    restoreView({ storage: memStorage(), doc: null }).cloudMode,
    'combined',
    'a fresh boot',
  );
});

test('Property 22: a Cloud_Mode persists, and any other stored value falls back to the default', () => {
  const others = fc.oneof(
    fc.string().filter((s) => !CLOUD_MODES.includes(s)),
    fc.integer(),
    fc.double(),
    fc.boolean(),
    fc.constant(null),
    fc.array(fc.constantFrom(...CLOUD_MODES)),
    fc.dictionary(fc.string(), fc.constantFrom(...CLOUD_MODES)),
  );
  // From the Zoom_Fit inward: a restored zoom is at least 1 (task 28.4, Req 36.16).
  const zoom = fc.double({ min: 1, max: 4, noNaN: true });
  fc.assert(
    fc.property(fc.constantFrom(...CLOUD_MODES), zoom, (m, z) => {
      const s = memStorage();
      restoreView({ storage: s, doc: null });
      Object.assign(SimState.view, { cloudMode: m, zoom: z });
      persistView(s);
      SimState.view = { mode: 'ortho', locality: 1 }; // a reload
      const rec = restoreView({ storage: s, doc: null });
      return rec.cloudMode === m && SimState.view.cloudMode === m && rec.zoom === z;
    }),
  );
  fc.assert(
    fc.property(others, zoom, (v, z) => {
      const raw = JSON.stringify({ ...VIEW_DEFAULTS, zoom: z, cloudMode: v });
      const rec = restoreView({ storage: memStorage({ [KEY]: raw }), doc: null });
      return rec.cloudMode === DEFAULT_CLOUD_MODE && rec.zoom === z;
    }),
  );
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
    ...{ slabDepth: 0, slabThickness: SLAB_MIN_PM, cloudMode: DEFAULT_CLOUD_MODE },
    ...{ lobeStyle: DEFAULT_LOBE_STYLE, cloudChamber: false, photonRays: true, raySquiggle: false },
  });
});

test('Property 25: a Lobe_Style persists, and any other stored value falls back to the default', () => {
  // Feature: canvas-first-ui, Property 25: Lobe_Style persists and falls back to the default
  assert.deepEqual([...LOBE_STYLES], ['faithful', 'textbook']);
  assert.equal(DEFAULT_LOBE_STYLE, 'faithful');
  assert.equal(VIEW_DEFAULTS.lobeStyle, 'faithful', 'Faithful is the default Lobe_Style');
  const others = fc.oneof(
    fc.string().filter((s) => !LOBE_STYLES.includes(s)),
    fc.integer(),
    fc.double(),
    fc.boolean(),
    fc.constant(null),
    fc.array(fc.constantFrom(...LOBE_STYLES)),
    fc.dictionary(fc.string(), fc.constantFrom(...LOBE_STYLES)),
  );
  const rest = fc.record({
    zoom: fc.double({ min: 1, max: 4, noNaN: true }), // a restored zoom is at least the Zoom_Fit
    cloudMode: fc.constantFrom(...CLOUD_MODES),
  });
  fc.assert(
    fc.property(fc.constantFrom(...LOBE_STYLES), rest, (style, r) => {
      const s = memStorage();
      restoreView({ storage: s, doc: null });
      Object.assign(SimState.view, { lobeStyle: style, ...r });
      persistView(s);
      SimState.view = { mode: 'ortho', locality: 1 }; // a reload
      const rec = restoreView({ storage: s, doc: null });
      return (
        rec.lobeStyle === style &&
        SimState.view.lobeStyle === style &&
        rec.zoom === r.zoom &&
        rec.cloudMode === r.cloudMode
      );
    }),
  );
  fc.assert(
    fc.property(others, rest, (v, r) => {
      const raw = JSON.stringify({ ...VIEW_DEFAULTS, ...r, lobeStyle: v });
      const rec = restoreView({ storage: memStorage({ [KEY]: raw }), doc: null });
      const kept = rec.zoom === r.zoom && rec.cloudMode === r.cloudMode;
      return rec.lobeStyle === DEFAULT_LOBE_STYLE && kept;
    }),
  );
  // A record saved before task 25.1 has no lobeStyle: it restores as Faithful, the rest kept.
  const old = { ...VIEW_DEFAULTS, zoom: 1.5, cloudMode: 'orbitals', lobeStyle: undefined };
  const rec = restoreView({ storage: memStorage({ [KEY]: JSON.stringify(old) }), doc: null });
  assert.deepEqual([rec.lobeStyle, rec.zoom, rec.cloudMode], ['faithful', 1.5, 'orbitals']);
  assert.equal(viewRecord({ lobeStyle: 'textbook' }).lobeStyle, 'textbook');
  for (const v of ['Textbook', 'teardrop', '', 0, null, ['textbook']])
    assert.equal(lobeStyleOf(v), 'faithful', JSON.stringify(v));
});

test('a restored zoom further out than the Zoom_Fit comes back as the fit (task 28.4, Req 36.16)', () => {
  for (const zoom of [0.5, 0.25, 0.99]) {
    const raw = JSON.stringify({ ...VIEW_DEFAULTS, zoom, panX: 12 });
    const rec = restoreView({ storage: memStorage({ [KEY]: raw }), doc: null });
    assert.equal(rec.zoom, 1, `${zoom}`);
    assert.equal(SimState.view.zoom, 1);
  }
  assert.equal(persistView(memStorage()), false, 'the settled record is the one tracked');
});

test('on the page a restored pan is clamped to the soft pan limit of the box framed in #simCanvas', () => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 400, fitRect: null });
  const canvas = { width: 1000, height: 800 };
  const doc = /** @type {any} */ ({ getElementById: (id) => (id === 'simCanvas' ? canvas : null), querySelectorAll: () => [] }); // prettier-ignore
  const raw = JSON.stringify({
    ...VIEW_DEFAULTS,
    zoom: 2,
    panX: 5000,
    panY: -30,
    cloudMode: 'density',
  });
  const rec = restoreView({ storage: memStorage({ [KEY]: raw }), doc });
  const ppm = 0.5 / 1.24; // the Zoom_Fit of the box on the canvas, written by the restore
  assert.ok(Math.abs(SimState.pxPerPm - ppm) < 1e-12);
  // At zoom 2 the box plus margin is 2000 × 1200 px over the 1000 × 800 canvas: ±500 px, ±200 px.
  assert.ok(Math.abs(rec.panX - 500 / (ppm * 2)) < 1e-9, `${rec.panX}`);
  assert.deepEqual([rec.zoom, rec.panY, rec.cloudMode], [2, -30, 'density']);
  const none = restoreView({ storage: memStorage(), doc }); // no record: the Zoom_Fit centred
  assert.deepEqual([none.zoom, none.panX, none.panY], [1, 0, 0]);
});
