/**
 * The Radiation Tools in the pointer router (subatomic-expansion task 3.13;
 * Req 17.4, 17.5, 17.8) over the stubbed Camera and Slingshot of
 * `sandboxFieldRouteTestKit.js`: under the Radioactive_Source a tap anywhere
 * runs the Radiation tap and selects nothing, a drag aims the beam through
 * the router's one aim with the `emit` intent and its release ends it, a
 * refused tap (the layer off) selects as Explore does, and the secondary
 * button still aims the Slingshot; under the Geiger_Counter a tap anywhere
 * runs the Radiation tap and a drag pans; under both, two fingers are the
 * Camera, early or late, and place, aim, and remove nothing; and `emitAim`
 * hands each gesture to the aim that began it. No gesture sends a Command.
 * **Validates: Requirements 17.4, 17.5, 17.8**
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { emptySelection } from "#pages/sandbox/sandboxFieldSelect.js";
import {
  MOL,
  EMPTY,
  PAST_WINDOW,
  at,
  detach,
  harness,
} from "./sandboxFieldRouteTestKit.js";
import {
  EMIT,
  EMIT_ELECTRON,
  EMIT_PHOTON,
  MEASURE_SPECTRUM,
  emitAim,
  isRadiationTool,
  radiationTap,
  trackTap,
} from "./sandboxFieldRadiation.js";
import { SECONDARY_BUTTON } from "./sandboxFieldGesture.js";

afterEach(detach);
const names = (calls) => calls.map(([n]) => n);
/** A router under `tool` whose Radiation tap records and returns `ok`. */
function under(tool, ok = true, sel = emptySelection()) {
  const taps = [];
  const h = harness(sel, {
    tool,
    radiation: (t, p) => (taps.push([t, p]), ok),
  });
  return { ...h, taps };
}

test("a Radioactive_Source tap anywhere runs the Radiation tap and selects nothing", () => {
  const { router, taps, calls, posted, state } = under("source", true, MOL());
  assert.equal(router.down(1, EMPTY), "press", "a press, not the Camera");
  router.up(1);
  router.down(2, at(1));
  router.up(2);
  assert.deepEqual(taps, [
    ["source", EMPTY],
    ["source", at(1)],
  ]);
  assert.deepEqual(
    [state.sel, calls, posted],
    [MOL(), [], []],
    "no Selection change, no Camera",
  );
});

test("a refused tap (the layer off) selects as under the Explore_Tool", () => {
  const { router, taps, state } = under("source", false, MOL());
  router.down(1, at(3));
  router.up(1);
  assert.equal(state.sel.atomId, 3, "the lone atom");
  router.down(2, EMPTY);
  router.up(2);
  assert.deepEqual([state.sel, taps.length], [emptySelection(), 2]);
});

test("a drag aims the beam with the emit intent; the release ends it, with no tap", () => {
  const { router, taps, calls, posted, drag } = under("source");
  drag(1, EMPTY, { x: 54, y: 400 }, { x: 80, y: 410 });
  assert.equal(router.modeOf(1), "aim");
  router.up(1);
  assert.deepEqual(calls, [
    ["aim.begin", 1, [-1], EMPTY, EMIT], // from the down point, once past the drag threshold
    ["aim.move", 1, { x: 80, y: 410 }],
    ["aim.release", 1],
  ]);
  drag(2, at(1), at(1, 30, 0));
  router.up(2);
  assert.deepEqual(
    calls[3].slice(0, 2).concat(calls[3][4]),
    ["aim.begin", 2, EMIT],
    "on an atom",
  );
  assert.deepEqual([taps, posted], [[], []]);
});

test("the secondary button under the source still aims the Slingshot (Req 8.8)", () => {
  const { router, calls } = under("source");
  router.down(1, at(3), SECONDARY_BUTTON);
  router.move(1, at(3, 40, 0));
  assert.deepEqual(calls[0], ["aim.begin", 1, [3], at(3)], "no emit intent");
});

test("two fingers are the Camera under both Tools, early or late, and do nothing else", () => {
  for (const tool of [
    "photon",
    "electron",
    "source",
    "geiger",
    "spectrometer",
  ]) {
    const { router, taps, calls, posted, tick, drag } = under(tool);
    router.down(1, EMPTY);
    router.down(2, at(1)); // within the Gesture_Window
    router.up(1);
    router.up(2);
    drag(3, EMPTY, { x: 90, y: 400 }); // a source beam aim, or a Geiger pan
    tick(PAST_WINDOW);
    router.down(4, at(2)); // late
    router.up(3);
    router.up(4);
    assert.deepEqual([taps, posted], [[], []], `${tool}: nothing placed`);
    const n = names(calls);
    assert.ok(
      n.includes("camera.begin") && !n.includes("aim.release"),
      `${tool}: ${n}`,
    );
    if (tool === "source")
      assert.ok(n.includes("aim.cancel"), "the late finger cancels the aim");
  }
});

test("a Geiger_Counter tap anywhere runs the Radiation tap; a drag pans", () => {
  const { router, taps, calls, state, drag } = under("geiger", true, MOL());
  assert.equal(router.down(1, at(1)), "camera");
  router.up(1);
  router.down(2, EMPTY);
  router.up(2);
  drag(3, EMPTY, { x: 50, y: 440 });
  router.up(3);
  assert.deepEqual(taps, [
    ["geiger", at(1)],
    ["geiger", EMPTY],
  ]);
  assert.deepEqual(state.sel, MOL());
  assert.ok(names(calls).includes("camera.update"), "the drag pans");
});

test("a tap no Tool took asks the track pick with its atom; a picked track selects nothing", () => {
  // The page's pick (sandboxTrackPick.js): the atom first, else a track is near.
  for (const tool of ["explore", "tweezer"]) {
    const asked = [];
    const track = (p, atomId) => (asked.push([p, atomId]), atomId < 0);
    const { router, state, calls } = harness(MOL(), { tool, track });
    router.down(1, at(3));
    router.up(1);
    assert.equal(
      state.sel.atomId,
      3,
      `${tool}: a tap on an atom still selects it`,
    );
    router.down(2, EMPTY);
    router.up(2);
    assert.equal(
      state.sel.atomId,
      3,
      `${tool}: the track was picked; the Selection stays`,
    );
    assert.deepEqual(asked, [[at(3), 3], [EMPTY, -1]], tool); // prettier-ignore
    router.down(3, EMPTY);
    router.move(3, { x: 50, y: 440 });
    router.up(3);
    assert.equal(asked.length, 2, `${tool}: a drag is no tap`);
    assert.ok(!names(calls).includes("aim.begin"));
  }
  // The Tools' own taps come first: a source placed, the track not asked.
  const asked = [];
  const { router } = harness(emptySelection(), { tool: 'source', radiation: () => true, track: (p) => (asked.push(p), true) }); // prettier-ignore
  router.down(1, EMPTY);
  router.up(1);
  assert.deepEqual(asked, []);
  assert.equal(
    trackTap(undefined, /** @type {any} */ ({ p0: EMPTY, atomId: -1 })),
    false,
  );
});

test("radiationTap and emitAim", () => {
  const g = { p0: { x: 3, y: 4 } };
  const seen = [];
  const tap = (t, p) => (seen.push([t, p]), true);
  assert.deepEqual(
    [
      "photon",
      "electron",
      "source",
      "geiger",
      "spectrometer",
      "place",
      "hand",
    ].map((t) => radiationTap(tap, t, /** @type {any} */ (g))),
    [true, true, true, true, true, false, false],
  );
  assert.equal(
    radiationTap(undefined, "source", /** @type {any} */ (g)),
    false,
  );
  assert.deepEqual(
    seen.map(([t]) => t),
    ["photon", "electron", "source", "geiger", "spectrometer"],
  );
  assert.deepEqual(
    [
      isRadiationTool("photon"),
      isRadiationTool("electron"),
      isRadiationTool("source"),
      isRadiationTool("spectrometer"),
      isRadiationTool("erase"),
    ],
    [true, true, true, true, false],
  );
  const log = [];
  const stub = (name) => ({
    begin: (...a) => log.push([name, "begin", a[3]]),
    move: () => log.push([name, "move"]),
    release: () => log.push([name, "release"]),
    cancel: () => log.push([name, "cancel"]),
  });
  const aim = emitAim(stub("sling"), stub("emit"));
  aim.begin(1, new Set(), { x: 0, y: 0 }, EMIT);
  aim.move(1, { x: 1, y: 0 });
  aim.release(1);
  aim.begin(3, new Set(), { x: 0, y: 0 }, EMIT_PHOTON);
  aim.cancel(3);
  aim.begin(5, new Set(), { x: 0, y: 0 }, EMIT_ELECTRON);
  aim.release(5);
  aim.begin(4, new Set(), { x: 0, y: 0 }, MEASURE_SPECTRUM);
  aim.release(4);
  aim.release(1); // nothing began: nothing ends
  aim.begin(2, new Set([3]), { x: 0, y: 0 });
  aim.cancel(2);
  assert.deepEqual(log, [
    ["emit", "begin", EMIT],
    ["emit", "move"],
    ["emit", "release"],
    ["emit", "begin", EMIT_PHOTON],
    ["emit", "cancel"],
    ["emit", "begin", EMIT_ELECTRON],
    ["emit", "release"],
    ["emit", "begin", MEASURE_SPECTRUM],
    ["emit", "release"],
    ["sling", "begin", undefined],
    ["sling", "cancel"],
  ]);
});
