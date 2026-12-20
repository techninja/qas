/**
 * Subatomic performance Target_Tests (task 7.8, Requirements 21.1 and 21.4).
 * The committed start-of-feature CLI budgets were 4 ms for `water_cluster`
 * and 8 ms for sparked `knallgas_3d`; this layer may use at most 1.05× them.
 * A flag-off `water_cluster` row checks that the gated path keeps that budget.
 * @module scripts/validate/tests/subPerf
 */
import { DEFAULT_CONFIG, registry } from "../registry.js";
import { runCase as defaultRunCase } from "../harness.js";
import { parseBench } from "./perf.js";

export const MAX_RATIO = 1.05;
export const CASES = Object.freeze([
  Object.freeze({
    id: "sub.perf.water",
    name: "water_cluster Subatomic Layer on vs start baseline",
    baselineMs: 4,
    args: Object.freeze(["water_cluster", "500", "--subatomic", "--bench"]),
  }),
  Object.freeze({
    id: "sub.perf.knallgas",
    name: "sparked knallgas_3d Subatomic Layer on vs start baseline",
    baselineMs: 8,
    args: Object.freeze([
      "knallgas_3d",
      "200",
      "--spark",
      "--subatomic",
      "--bench",
    ]),
  }),
  Object.freeze({
    id: "sub.perf.off",
    name: "water_cluster Subatomic Layer off vs start baseline",
    baselineMs: 4,
    args: Object.freeze(["water_cluster", "500", "--bench"]),
  }),
]);

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const expectation = (baselineMs) =>
  `mean_ms<=${baselineMs * MAX_RATIO} (${MAX_RATIO}x start)`;

/** Check one `--bench` result against its start-of-feature baseline. */
export function checkRelativeBench(stdout, baselineMs) {
  const expected = expectation(baselineMs);
  const b = parseBench(stdout);
  if (!b) return { pass: false, metric: "no bench line", expected };
  const ratio = b.mean_ms / baselineMs;
  return {
    pass: ratio <= MAX_RATIO,
    metrics: {
      mean_ms: b.mean_ms,
      p95_ms: b.p95_ms,
      start_ms: baselineMs,
      ratio: r4(ratio),
    },
    expected,
  };
}

/** Run one case through the shared CLI harness. */
export const runPerfCase = (c, ctx = {}, runCase = defaultRunCase) =>
  runCase(
    [...c.args, "--config", ctx.config ?? DEFAULT_CONFIG],
    (stdout) => checkRelativeBench(stdout, c.baselineMs),
    expectation(c.baselineMs),
  );

/** Register the three exclusive Target_Tests. */
export function register(reg = registry) {
  for (const c of CASES) {
    reg.test({
      id: c.id,
      name: c.name,
      kind: "target",
      exclusive: true,
      run: (ctx) => runPerfCase(c, ctx),
    });
  }
}

register();
