/** Unit coverage for the Phase D Moseley metric and Target_Test registration. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRegistry } from "../registry.js";
import { register, TESTS } from "./subD.js";
import {
  OUTPUT_TOLERANCE_EV,
  XRAY_TABLE,
  moseleyMetric,
} from "./subDMetrics.js";

const samples = () =>
  XRAY_TABLE.elements.map((element) => ({
    z: element.z,
    emittedEv: Number(
      element.lines.find((line) => line.family === "Kalpha").energy_ev,
    ),
    photoelectricEvents: 1,
  }));

test("subD registers one non-phase Target_Test", () => {
  const reg = createRegistry();
  register(reg);
  assert.deepEqual(reg.ids(), ["sub.moseley"]);
  assert.equal(TESTS[0].kind, "target");
  assert.equal(TESTS[0].phase, undefined);
});

test("Moseley metric reports table, event, monotonic, and relative tolerances", () => {
  const result = moseleyMetric(samples());
  assert.equal(result.pass, true, result.detail);
  assert.equal(result.metrics.covered_elements, "12/12");
  assert.equal(result.metrics.photoelectric_event_cases, "12/12");
  assert.equal(result.metrics.monotonic_pairs, "11/11");
  assert.ok(result.metrics.max_table_error_ev <= OUTPUT_TOLERANCE_EV);
  assert.ok(result.metrics.max_moseley_relative_error <= 0.05);
  assert.match(result.expected.moseley_trend, /strictly increasing/);
});

test("Moseley metric fails missing events, output drift, and a broken trend", () => {
  const noEvent = samples();
  noEvent[0].photoelectricEvents = 0;
  assert.equal(moseleyMetric(noEvent).pass, false);

  const drift = samples();
  drift[0].emittedEv += OUTPUT_TOLERANCE_EV * 2;
  assert.equal(moseleyMetric(drift).pass, false);

  const falling = samples();
  falling[1].emittedEv = falling[0].emittedEv - 1;
  assert.equal(moseleyMetric(falling).pass, false);
});
