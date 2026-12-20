/**
 * Unit tests for the Performance_Budget checks of the perf harness
 * (canvas-first-ui task 12.1).
 * **Validates: Requirements 18.2, 18.3, 18.4, 18.5, 18.6**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as B from "./perfBudgets.js";

const fpsM = (renderFps) => ({
  scene: "knallgas_3d",
  atoms: 192,
  renderFps,
  frameP95Ms: 17,
  drawP50Ms: 3,
  drawP95Ms: 5,
});

test("median and percentile", () => {
  assert.equal(B.median([]), null);
  assert.equal(B.median([3, 1, 2]), 2);
  assert.equal(B.median([4, 1, 3, 2]), 2.5);
  assert.equal(B.percentile([], 95), null);
  assert.equal(B.percentile([5, 1, 4, 2, 3], 50), 3);
  assert.equal(B.percentile([5, 1, 4, 2, 3], 95), 5);
  assert.equal(B.percentile([7], 0), 7);
});

test("summarize: rates, p95 frame gap and draw time from one window", () => {
  const frames = [0, 1, 2, 3, 4].map((i) => ({
    t: 10 + i * 20,
    begin: 8 + i * 20,
  }));
  const s = B.summarize({ seconds: 2, steps: 120, frames });
  assert.equal(s.simStepsPerSec, 60);
  assert.equal(s.renderFps, 2.5);
  assert.equal(s.frameP95Ms, 20);
  assert.equal(s.drawP50Ms, 2);
  assert.equal(s.drawP95Ms, 2);
  assert.equal(
    B.summarize({ seconds: 1, steps: 0, frames: [] }).frameP95Ms,
    null,
  );
});

test("checkFps passes within the 5% tolerance and fails below it", () => {
  assert.equal(B.checkFps(fpsM(60), 60, "18.2").pass, true);
  assert.equal(B.checkFps(fpsM(57), 60, "18.2").pass, true);
  assert.equal(B.checkFps(fpsM(56.9), 60, "18.2").pass, false);
  const r = B.checkFps(fpsM(29), 30, "18.3");
  assert.deepEqual(
    [r.id, r.req, r.op, r.target, r.value, r.pass],
    ["fps.knallgas_3d", "18.3", ">=", 30, 29, true],
  );
  assert.match(r.label, /192 atoms/);
});

test("checkIsolation: unchanged steps/s passes, a drop fails, a renderer that did not slow is void", () => {
  const m = (steps, fps) => ({
    speed: 1,
    slowMs: 50,
    base: { simStepsPerSec: 60, renderFps: 60 },
    slowed: { simStepsPerSec: steps, renderFps: fps },
  });
  const ok = B.checkIsolation(m(59, 15));
  assert.equal(ok.pass, true);
  assert.equal(ok.value, 1.7);
  assert.equal(B.checkIsolation(m(56, 15)).pass, false);
  const voided = B.checkIsolation(m(60, 45));
  assert.equal(voided.pass, false);
  assert.match(voided.note, /void/);
  assert.equal(
    B.checkIsolation({ ...m(60, 15), speed: "max" }).id,
    "isolation.max",
  );
  assert.equal(
    B.checkIsolation({
      ...m(0, 15),
      base: { simStepsPerSec: 0, renderFps: 60 },
    }).value,
    null,
  );
});

test("reflectAfter counts frames from the event, skipping frames drawn before it", () => {
  const f = (t, begin, ok) => ({ t, begin, ok });
  const frames = [
    f(10, 5, false),
    f(27, 22, false),
    f(44, 39, true),
    f(61, 56, true),
  ];
  // Event at 20 (between frames): the frame begun at 22 misses, the one at 39 shows it.
  assert.equal(B.reflectAfter(frames, 20, (x) => x.ok)?.frames, 2);
  // Event at 25, handled inside the frame begun at 22: that frame does not count; 39 shows it.
  assert.equal(B.reflectAfter(frames, 25, (x) => x.ok)?.frames, 1);
  // Reflected by the first frame after the event.
  assert.equal(B.reflectAfter(frames, 30, (x) => x.ok)?.frame.t, 44);
  assert.equal(B.reflectAfter(frames, 30, (x) => x.ok)?.frames, 1);
  assert.equal(
    B.reflectAfter(frames, 70, (x) => x.ok),
    null,
  );
  assert.equal(
    B.reflectAfter([], 0, () => true),
    null,
  );
});

test("checkLatency judges the median; no samples fails", () => {
  const r = B.checkLatency(
    "select",
    "Selection",
    "frames",
    1,
    [1, 1, 2],
    [8, 9, 20],
  );
  assert.deepEqual(
    [r.id, r.req, r.value, r.pass],
    ["latency.select", "18.5", 1, true],
  );
  assert.match(
    r.note,
    /3 trials, max 2 frames; end to end median 9 ms, max 20 ms/,
  );
  assert.match(
    B.checkLatency("aim", "Slingshot", "frames", 1, [1]).note,
    /1 trials, max 1 frame$/,
  );
  assert.equal(
    B.checkLatency("trap.drawn", "Trap", "frames", 1, [2, 2, 1]).pass,
    false,
  );
  assert.equal(
    B.checkLatency("trap.command", "Trap", "ms", B.FRAME_MS, [0.4, 16]).pass,
    true,
  );
  const none = B.checkLatency("aim", "Slingshot", "frames", 1, []);
  assert.equal(none.pass, false);
  assert.equal(none.value, null);
  assert.match(none.note, /not measured/);
});

test("allPass needs at least one row and every row passing", () => {
  assert.equal(B.allPass([]), false);
  assert.equal(B.allPass([{ pass: true }, { pass: true }]), true);
  assert.equal(B.allPass([{ pass: true }, { pass: false }]), false);
});

test("REFERENCE names the two reference scenes and their fps targets (Req 18.1–18.3)", () => {
  assert.deepEqual(B.REFERENCE.scenes, {
    light: "knallgas_3d",
    heavy: "water_liquid",
  });
  assert.deepEqual(B.REFERENCE.fps, { light: 60, heavy: 30 });
  assert.deepEqual(B.REFERENCE.subatomicFps, { light: 57, heavy: 28.5 });
  assert.deepEqual(B.REFERENCE.viewport, { width: 1024, height: 768 });
});
