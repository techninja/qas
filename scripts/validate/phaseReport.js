/**
 * Per-seed report of a Lab_Experiment Target_Test (Req 8.2–8.4).
 *
 * A phase test's `check(rows)` gets the Matrix_Rows of its blocks from the
 * one Matrix_Sweep of the invocation, including the Seed_Sweep of its scene.
 * `seedReport` groups the rows by seed, computes the metric per seed, and
 * compares it with the reference value inside one of two bands:
 *
 * - Reference_Tolerance: |sim − ref| ≤ uncertainty + 0.05·|ref|;
 * - Rate_Tolerance: |log₁₀(sim / ref)| ≤ log₁₀ 3 (`withinRateTolerance`).
 *
 * The test passes when every seed passes and there is at least one seed.
 * An `error` row, a missing metric, or a metric that throws fails its seed.
 * @module scripts/validate/phaseReport
 */
import { referenceValue } from './reference.js';
import { RATE_TOLERANCE_FACTOR, withinRateTolerance } from './metricsStats.js';
/** Fraction of |ref| added to the uncertainty in Reference_Tolerance. */
export const REFERENCE_MARGIN = 0.05;
/** Rounding slack so a value exactly on a band edge passes. */
const EPS = 1e-12;
/** @typedef {Record<string, any>} Row */
/** @typedef {{ kind: 'reference' | 'rate', reference: number, unit: string | null,
 *              lo: number, hi: number, text: string }} Band */
/** @typedef {{ seed: string, metric: number | null, reference: number, band: string,
 *              pass: boolean, error?: string }} SeedResult */
const num = (/** @type {number} */ x) => (Number.isFinite(x) ? +x.toPrecision(4) : x);
/**
 * Pass band of a Reference_Dataset entry. `rate: true` (or an Arrhenius
 * entry) gives Rate_Tolerance; else Reference_Tolerance from `uncertainty`.
 * @param {any} entry @param {{ rate?: boolean, T_K?: number }} [opts]
 * @returns {Band}
 */
export function bandOf(entry, opts = {}) {
  const reference = /** @type {number} */ (referenceValue(entry, { T_K: opts.T_K }));
  if (typeof reference !== 'number' || !Number.isFinite(reference))
    throw new Error(`${entry?.id}: reference value is not a number`);
  const unit = entry.unit ?? null;
  const u = unit ? ` ${unit}` : '';
  if (opts.rate === true || entry.arrhenius) {
    const f = RATE_TOLERANCE_FACTOR;
    return {
      kind: 'rate',
      reference,
      unit,
      lo: reference / f,
      hi: reference * f,
      text: `×/÷${f} of ${num(reference)}${u}`,
    };
  }
  const half = (entry.uncertainty ?? 0) + REFERENCE_MARGIN * Math.abs(reference);
  return {
    kind: 'reference',
    reference,
    unit,
    lo: reference - half,
    hi: reference + half,
    text: `${num(reference)} ± ${num(half)}${u}`,
  };
}
/** Whether `value` lies in `band`. @param {number} value @param {Band} band */
export function withinBand(value, band) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (band.kind === 'rate') return withinRateTolerance(value, band.reference);
  const half = (band.hi - band.lo) / 2;
  return Math.abs(value - band.reference) <= half * (1 + EPS) + EPS;
}
/** Seed key of a row: its absolute seed, else its seed-axis coordinate. @param {Row} r */
export const seedOfRow = (r) =>
  String(r.seed ?? (Array.isArray(r.coords) ? r.coords[3] : undefined) ?? '?');
/**
 * Rows grouped by seed, in first-seen order.
 * @param {Row[]} rows @param {(r: Row) => string} [seedOf]
 * @returns {Map<string, Row[]>}
 */
export function groupBySeed(rows, seedOf = seedOfRow) {
  const out = new Map();
  for (const r of rows) {
    const k = seedOf(r);
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(r);
  }
  return out;
}
/**
 * Per-seed report and overall pass of one Target_Test.
 * @param {Row[]} rows - Matrix_Rows of the test (all blocks, all seeds).
 * @param {{ metric: (rows: Row[], seed: string) => number, entry: any,
 *           rate?: boolean, T_K?: number, name?: string,
 *           seedOf?: (r: Row) => string }} spec
 * @returns {{ pass: boolean, seeds: SeedResult[], band: Band,
 *             metrics: Record<string, string>, expected: Record<string, string>, detail: string }}
 */
export function seedReport(rows, spec) {
  const band = bandOf(spec.entry, spec);
  const name = spec.name ?? 'metric';
  /** @type {SeedResult[]} */
  const seeds = [];
  for (const [seed, rs] of groupBySeed(rows, spec.seedOf)) {
    const base = { seed, reference: band.reference, band: band.text };
    const bad = rs.find((r) => r.status === 'error');
    if (bad) {
      seeds.push({ ...base, metric: null, pass: false, error: `error: ${bad.error ?? 'error'}` });
      continue;
    }
    try {
      const m = spec.metric(rs, seed);
      if (typeof m !== 'number' || !Number.isFinite(m)) throw new Error(`no ${name} (${m})`);
      seeds.push({ ...base, metric: m, pass: withinBand(m, band) });
    } catch (e) {
      seeds.push({
        ...base,
        metric: null,
        pass: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
  const pass = seeds.length > 0 && seeds.every((s) => s.pass);
  const passed = seeds.filter((s) => s.pass).length;
  const lines = seeds.map(
    (s) =>
      `seed ${s.seed}: ${s.pass ? 'PASS' : 'FAIL'} ${name}=${s.metric === null ? s.error : num(s.metric)} ref=${num(s.reference)} band=${s.band}`,
  );
  return {
    pass,
    seeds,
    band,
    metrics: {
      summary: `${name}: ${seeds.map((s) => `${s.seed}${s.pass ? '✓' : '✗'}`).join(' ') || 'no seeds'}`,
      seeds: `${passed}/${seeds.length}`,
    },
    expected: { [spec.entry.id]: band.text },
    detail: (seeds.length ? lines : ['no Matrix_Rows']).join('\n  '),
  };
}
