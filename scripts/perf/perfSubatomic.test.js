/** Unit coverage for Subatomic_Layer browser perf setup (task 7.8). */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkFpsFloor,
  loadSceneSubatomic,
  subatomicFpsRows,
} from "./perfSubatomic.js";

const frameWindow = (n) => ({
  seconds: 1,
  steps: 60,
  frames: Array.from({ length: n }, (_, i) => ({
    t: i * 16,
    begin: i * 16 - 1,
  })),
});

const fakePage = (values) => {
  const waits = [];
  return {
    waits,
    async evaluate() {
      return values.shift();
    },
    async waitForFunction(_fn, seq, options) {
      waits.push({ seq, options });
    },
  };
};

test("checkFpsFloor enforces and reports the exact acceptance floor", () => {
  const m = {
    scene: "knallgas_3d",
    atoms: 192,
    renderFps: 57,
    frameP95Ms: 17,
    drawP50Ms: 2,
    drawP95Ms: 3,
  };
  const at = checkFpsFloor(m, 57, "18.2, 21.2");
  assert.deepEqual(
    [at.id, at.req, at.target, at.value, at.pass],
    ["fps.knallgas_3d.subatomic", "18.2, 21.2", 57, 57, true],
  );
  assert.match(at.label, /Subatomic Layer on/);
  assert.equal(
    checkFpsFloor({ ...m, renderFps: 56.9 }, 57, "21.2").pass,
    false,
  );
});

test("loadSceneSubatomic waits for the worker command before measuring", async () => {
  const page = fakePage([192, 41]);
  assert.equal(
    await loadSceneSubatomic(/** @type {any} */ (page), "knallgas_3d"),
    192,
  );
  assert.deepEqual(page.waits, [{ seq: 41, options: { timeout: 10000 } }]);
  await assert.rejects(
    () =>
      loadSceneSubatomic(
        /** @type {any} */ (fakePage([192, null])),
        "knallgas_3d",
      ),
    /cannot enable Subatomic Layer/,
  );
});

test("subatomicFpsRows reports the exact 57 and 28.5 fps floors", async () => {
  const page = fakePage([192, 1, frameWindow(57), 384, 2, frameWindow(29)]);
  const messages = [];
  const result = await subatomicFpsRows(/** @type {any} */ (page), {
    light: "knallgas_3d",
    heavy: "water_liquid",
    seconds: 1,
    say: (s) => messages.push(s),
  });
  assert.deepEqual(
    result.rows.map((r) => [r.target, r.value, r.pass]),
    [
      [57, 57, true],
      [28.5, 29, true],
    ],
  );
  assert.ok(result.raw.every((m) => m.subatomic === true));
  assert.ok(messages.every((s) => s.includes("Subatomic Layer on")));
});
