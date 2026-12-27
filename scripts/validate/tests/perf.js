/**
 * Perf Target_Tests, each one `--bench` run in one `qas_sim` process (D8,
 * not a Matrix_Sweep), mean ms per frame against a target:
 * - T22 (Req 17.2): `water_cluster 500 --bench`, mean ≤ 4 ms.
 * - T25 (24.6, Req 17.1): `knallgas_3d 200 --spark --bench`, mean ≤ 8 ms.
 *   `--spark` ignites at the scene's default frame before the timed loop, so
 *   all 200 timed frames are post-ignition (free O/H atoms, the LEPS load).
 *
 * Both are registered `exclusive`, so the registry runs them alone after
 * every other test and the Matrix_Sweep (which uses all cores) have finished.
 * @module scripts/validate/tests/perf
 */
import { DEFAULT_CONFIG, registry as defaultRegistry } from '../registry.js';
import { runCase as defaultRunCase } from '../harness.js';

/** T22 target mean ms per frame. */
export const TARGET_MS = 4;
export const ARGS = Object.freeze(['water_cluster', '500', '--bench']);
export const EXPECTED = `mean_ms<=${TARGET_MS}`;

/** T25 target mean ms per frame. */
export const T25_TARGET_MS = 8;
export const T25_ARGS = Object.freeze(['knallgas_3d', '200', '--spark', '--bench']);
export const T25_EXPECTED = `mean_ms<=${T25_TARGET_MS}`;

/** `args` plus `--config <name>` (default `baseline`), as in `baseline.js`. */
const withConfig = (
  /** @type {readonly string[]} */ args,
  /** @type {string | null | undefined} */ config,
) => [...args, '--config', config ?? DEFAULT_CONFIG];

/**
 * Parse the single `bench mean_ms=<f> p95_ms=<f>` line of `--bench` stdout.
 * @param {string} stdout
 * @returns {{ mean_ms: number, p95_ms: number } | null} null if no valid line.
 */
export function parseBench(stdout) {
  const num = '([0-9]+(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)';
  const re = new RegExp(`^bench mean_ms=${num} p95_ms=${num}$`);
  for (const line of String(stdout ?? '').split('\n')) {
    const m = line.trim().match(re);
    if (m) return { mean_ms: +m[1], p95_ms: +m[2] };
  }
  return null;
}

/**
 * Pure check: pass iff mean ms per frame ≤ `targetMs` (default T22's).
 * @param {string} stdout @param {number} [targetMs]
 */
export function checkBench(stdout, targetMs = TARGET_MS) {
  const expected = `mean_ms<=${targetMs}`;
  const b = parseBench(stdout);
  if (!b) return { pass: false, metric: 'no bench line', expected };
  return {
    pass: b.mean_ms <= targetMs,
    metrics: { mean_ms: b.mean_ms, p95_ms: b.p95_ms },
    expected,
  };
}

/**
 * Run a bench case through the harness, forwarding `--config`.
 * @param {readonly string[]} args @param {number} targetMs
 * @param {{ config?: string | null }} ctx @param {typeof defaultRunCase} runCase
 */
const runBench = (args, targetMs, ctx, runCase) =>
  runCase(
    withConfig(args, ctx.config),
    (stdout) => checkBench(stdout, targetMs),
    `mean_ms<=${targetMs}`,
  );

/**
 * Run T22 through the harness, forwarding `--config`.
 * @param {{ config?: string | null }} [ctx] @param {typeof defaultRunCase} [runCase]
 */
export const runPerf = (ctx = {}, runCase = defaultRunCase) =>
  runBench(ARGS, TARGET_MS, ctx, runCase);

/**
 * Run T25 through the harness, forwarding `--config`.
 * @param {{ config?: string | null }} [ctx] @param {typeof defaultRunCase} [runCase]
 */
export const runPerfKnallgas3d = (ctx = {}, runCase = defaultRunCase) =>
  runBench(T25_ARGS, T25_TARGET_MS, ctx, runCase);

/** Register T22 and T25. @param {{ test: Function }} [reg] */
export function register(reg = defaultRegistry) {
  reg.test({
    id: 'T22',
    name: 'water-bench',
    kind: 'target',
    exclusive: true,
    run: (ctx) => runPerf(ctx),
  });
  reg.test({
    id: 'T25',
    name: 'knallgas3d-bench',
    kind: 'target',
    exclusive: true,
    run: (ctx) => runPerfKnallgas3d(ctx),
  });
}

register();
