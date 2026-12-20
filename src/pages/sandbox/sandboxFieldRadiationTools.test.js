/**
 * The Radiation Tools' page side (subatomic-expansion task 3.13; Req 17.4,
 * 17.5, 17.8) over a stubbed page (the layer, the box, the frame, and a
 * projection where a canvas px is 2 pm): a source tap places an isotropic
 * source of the armed kind on the slab, or removes the one drawn under it; a
 * beam aim's release places a source emitting along the drag, and one within
 * the drag threshold an isotropic one; a cancel places nothing; MAX_SOURCES
 * replace the oldest; the stop control removes them all; a Geiger tap places
 * the detector, a tap inside removes it, and one elsewhere moves it; and with
 * the layer off nothing is placed and the tap returns false.
 * **Validates: Requirements 17.4, 17.5, 17.8**
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { MAX_SOURCES } from "#sim/radiationSources.js";
import {
  EMIT_ELECTRON,
  EMIT_PHOTON,
  MEASURE_SPECTRUM,
} from "./sandboxFieldRadiation.js";
import { setPhotonWavelength } from "./sandboxFieldRadiationPhoton.js";
import { setElectronEnergy } from "./sandboxFieldRadiationElectron.js";
import {
  createRadiationTools,
  sourceNear,
} from "./sandboxFieldRadiationTools.js";
import {
  setSpectrometerDraft,
  setSpectrometerRegion,
  spectrometerDraft,
  spectrometerRegion,
} from "#sim/spectrometerRegion.js";
import * as src from "./sandboxFieldRadiationSource.js";
import {
  geiger,
  inGeiger,
  removeGeiger,
} from "./sandboxFieldRadiationGeiger.js";

const page = { on: true, frame: 30 };
const PAGE = {
  layerOn: () => page.on,
  box: () => [2000, 1200, 0],
  frame: () => page.frame,
  project: (/** @type {any} */ s) =>
    /** @type {[number, number]} */ ([s.x / 2, s.y / 2]),
};
const toSlab = (/** @type {any} */ p) => ({ x: 2 * p.x, y: 2 * p.y, z: 0 });
const tools = () => createRadiationTools(toSlab, PAGE);
const brief = () => src.sources().map((s) => [s.kind, s.x, s.y, s.dir, s.f0]);

beforeEach(() => {
  Object.assign(page, { on: true, frame: 30 });
  src.clearSources();
  src.chooseSourceKind("alpha");
  removeGeiger();
  setSpectrometerRegion(null);
  setSpectrometerDraft(null);
});

test("a source tap places an isotropic source of the armed kind, or removes the one under it", () => {
  const { tap } = tools();
  assert.equal(tap("source", { x: 100, y: 50 }), true);
  src.chooseSourceKind("gamma");
  assert.equal(tap("source", { x: 300, y: 50 }), true);
  assert.deepEqual(brief(), [
    ["alpha", 200, 100, null, 30],
    ["gamma", 600, 100, null, 30],
  ]);
  assert.equal(sourceNear({ x: 120, y: 60 }, 32, PAGE.project)?.kind, "alpha");
  tap("source", { x: 110, y: 60 }); // within the pick radius of the first
  assert.deepEqual(
    brief().map(([k]) => k),
    ["gamma"],
    "removed",
  );
  assert.equal(tap("place", { x: 0, y: 0 }), false, "not a Radiation Tool");
});

test("a beam aim places a source along the drag on release; a short one is isotropic", () => {
  const { aim } = tools();
  aim.begin(1, new Set(), { x: 100, y: 100 });
  aim.move(1, { x: 130, y: 140 });
  assert.deepEqual(src.sourceAim(), {
    p0: { x: 100, y: 100 },
    p: { x: 130, y: 140 },
  });
  aim.release();
  assert.equal(src.sourceAim(), null);
  assert.deepEqual(
    brief(),
    [["alpha", 200, 200, [0.6, 0.8, 0], 30]],
    "at the down point",
  );
  aim.begin(2, new Set(), { x: 400, y: 100 });
  aim.move(2, { x: 403, y: 102 }); // after a long press: within the drag threshold
  aim.release();
  assert.equal(src.sources()[1].dir, null);
  aim.begin(3, new Set(), { x: 500, y: 100 });
  aim.move(3, { x: 560, y: 100 });
  aim.cancel();
  assert.deepEqual(
    [src.sources().length, src.sourceAim()],
    [2, null],
    "a cancel places nothing",
  );
});

test("at most MAX_SOURCES: a further one replaces the oldest; the stop control removes all", () => {
  const { tap } = tools();
  for (let i = 0; i <= MAX_SOURCES; i++)
    tap("source", { x: 100 * i + 50, y: 300 });
  assert.equal(src.sources().length, MAX_SOURCES);
  assert.equal(src.sources()[0].x, 300, "the oldest went");
  const seen = [];
  const doc = /** @type {any} */ ({
    dispatchEvent: (/** @type {Event} */ e) => seen.push(e.type),
  });
  src.stopSources(doc);
  assert.deepEqual([src.sources().length, seen], [0, [src.SOURCE_EVENT]]);
});

test("the Photon_Source sends the chosen wavelength as a lamp tap or aimed laser drag", () => {
  const sent = [];
  setPhotonWavelength(589);
  const { tap, aim } = createRadiationTools(toSlab, PAGE, (m) => sent.push(m));
  assert.equal(tap("photon", { x: 100, y: 50 }), true);
  aim.begin(1, new Set(), { x: 200, y: 100 }, EMIT_PHOTON);
  aim.move(1, { x: 230, y: 140 });
  aim.release();
  assert.deepEqual(sent, [
    { x: 200, y: 100, z: 0, dx: 0, dy: 0, dz: 0, wavelength: 589 },
    { x: 400, y: 200, z: 0, dx: 0.6, dy: 0.8, dz: 0, wavelength: 589 },
  ]);
  assert.equal(src.sources().length, 0);
});

test("the Electron_Gun sends the chosen energy as an accessible +x tap or aimed drag", () => {
  const sent = [];
  setElectronEnergy(100);
  const { tap, aim } = createRadiationTools(
    toSlab,
    PAGE,
    undefined,
    undefined,
    (m) => sent.push(m),
  );
  assert.equal(tap("electron", { x: 100, y: 50 }), true);
  aim.begin(1, new Set(), { x: 200, y: 100 }, EMIT_ELECTRON);
  aim.move(1, { x: 230, y: 140 });
  aim.release();
  assert.deepEqual(sent, [
    { x: 200, y: 100, z: 0, dx: 1, dy: 0, dz: 0, ke: 100 },
    { x: 400, y: 200, z: 0, dx: 0.6, dy: 0.8, dz: 0, ke: 100 },
  ]);
  assert.equal(src.sources().length, 0);
});

test("the Spectrometer tap opens the whole scene and a drag opens its normalized region", () => {
  let opens = 0;
  const { tap, aim } = createRadiationTools(
    toSlab,
    PAGE,
    undefined,
    () => opens++,
  );
  setSpectrometerRegion({ x0: 1, x1: 2, y0: 3, y1: 4 });
  assert.equal(tap("spectrometer", { x: 10, y: 20 }), true);
  assert.deepEqual([spectrometerRegion(), opens], [null, 1]);
  aim.begin(1, new Set(), { x: 400, y: 300 }, MEASURE_SPECTRUM);
  aim.move(1, { x: 100, y: 50 });
  assert.deepEqual(spectrometerDraft(), {
    p0: { x: 400, y: 300 },
    p: { x: 100, y: 50 },
  });
  aim.release();
  assert.deepEqual(
    [spectrometerRegion(), spectrometerDraft(), opens],
    [{ x0: 200, x1: 800, y0: 100, y1: 600 }, null, 2],
  );
  aim.begin(2, new Set(), { x: 0, y: 0 }, MEASURE_SPECTRUM);
  aim.cancel();
  assert.equal(spectrometerDraft(), null);
});

test("a Geiger tap places the detector, inside removes it, elsewhere moves it", () => {
  const { tap } = tools();
  assert.equal(tap("geiger", { x: 500, y: 300 }), true);
  assert.deepEqual(geiger(), { x: 1000, y: 600, z: 0, r: 100 });
  assert.equal(inGeiger({ x: 1090, y: 600 }, PAGE.box()), true);
  tap("geiger", { x: 100, y: 100 });
  assert.deepEqual([geiger()?.x, geiger()?.y], [200, 200], "moved");
  tap("geiger", { x: 120, y: 110 });
  assert.equal(geiger(), null, "a tap inside removes it");
  // Periodic: a detector at the edge is inside across it.
  tap("geiger", { x: 10, y: 300 });
  assert.equal(inGeiger({ x: 1950, y: 600 }, PAGE.box()), true);
});

test("with the layer off a tap places nothing and returns false; an aim shows nothing", () => {
  page.on = false;
  const { tap, aim } = tools();
  assert.deepEqual(
    [
      tap("photon", { x: 1, y: 1 }),
      tap("electron", { x: 1, y: 1 }),
      tap("source", { x: 1, y: 1 }),
      tap("geiger", { x: 1, y: 1 }),
      tap("spectrometer", { x: 1, y: 1 }),
    ],
    [false, false, false, false, false],
  );
  aim.begin(1, new Set(), { x: 1, y: 1 });
  aim.move(1, { x: 90, y: 1 });
  aim.release();
  assert.deepEqual(
    [src.sources().length, geiger(), src.sourceAim()],
    [0, null, null],
  );
});
