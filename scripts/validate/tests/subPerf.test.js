/** Unit coverage for the subatomic CLI performance targets (task 7.8). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRegistry } from "../registry.js";
import {
  CASES,
  MAX_RATIO,
  checkRelativeBench,
  register,
  runPerfCase,
} from "./subPerf.js";

test("relative bench check reports baseline, ratio, and the 1.05 limit", () => {
  assert.equal(MAX_RATIO, 1.05);
  const at = checkRelativeBench("bench mean_ms=4.200 p95_ms=5.000", 4);
  assert.equal(at.pass, true);
  assert.deepEqual(at.metrics, {
    mean_ms: 4.2,
    p95_ms: 5,
    start_ms: 4,
    ratio: 1.05,
  });
  assert.match(at.expected, /1\.05x start/);
  assert.equal(
    checkRelativeBench("bench mean_ms=4.201 p95_ms=5.000", 4).pass,
    false,
  );
  assert.deepEqual(checkRelativeBench("bad output", 4), {
    pass: false,
    metric: "no bench line",
    expected: "mean_ms<=4.2 (1.05x start)",
  });
});

test("cases pin layer-on CLI arguments and a flag-off comparison", () => {
  assert.deepEqual(
    CASES.map((c) => [c.id, c.baselineMs, c.args.includes("--subatomic")]),
    [
      ["sub.perf.water", 4, true],
      ["sub.perf.knallgas", 8, true],
      ["sub.perf.off", 4, false],
    ],
  );
  assert.deepEqual(CASES[0].args.slice(0, 2), ["water_cluster", "500"]);
  assert.deepEqual(CASES[1].args.slice(0, 3), [
    "knallgas_3d",
    "200",
    "--spark",
  ]);
});

test("runPerfCase forwards the selected config and returns ratio metrics", async () => {
  const calls = [];
  const runCase = async (args, check) => (
    calls.push(args),
    check("bench mean_ms=2 p95_ms=3")
  );
  const result = await runPerfCase(CASES[0], { config: "cfgA" }, runCase);
  assert.equal(result.pass, true);
  assert.equal(result.metrics.ratio, 0.5);
  assert.deepEqual(calls, [[...CASES[0].args, "--config", "cfgA"]]);
});

test("register adds three exclusive Target_Tests", () => {
  const reg = createRegistry();
  register(reg);
  assert.deepEqual(
    reg.ids(),
    CASES.map((c) => c.id),
  );
  for (const id of reg.ids()) {
    assert.equal(reg.get(id)?.kind, "target");
    assert.equal(reg.get(id)?.exclusive, true);
  }
});
