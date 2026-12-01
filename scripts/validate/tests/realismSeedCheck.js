/**
 * Seed sweep results and the SEEDS check (split from realism.js).
 * @module scripts/validate/tests/realismSeedCheck
 */
import { seedBaselines, seedExperiments, seedTokens } from './realismSeeds.js';
import { readUpgradeTodo } from '../thresholdApprovals.js';

/** @typedef {Record<string, any>} Row */

/** Seed label of a row: its seed-axis token (via `coords[3]`), else the absolute seed. */
const seedLabel = (/** @type {Row} */ row, /** @type {(string | number)[]} */ tokens) => {
  const i = Array.isArray(row.coords) ? row.coords[3] : null;
  return String(i !== null && i !== undefined && tokens[i] !== undefined ? tokens[i] : row.seed);
};
/** `{k: v}` as `k=v` words. @param {Record<string, unknown>} o */
const words = (o) =>
  Object.entries(o ?? {})
    .map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toFixed(3) : v}`)
    .join(' ');
/**
 * Per-seed results of every seed-sweep test.
 * @param {Row[]} rows - Rows of the SEEDS test (block id = test id).
 * @param {(string | number)[]} tokens - Seed axis values, in axis order.
 * @returns {Record<string, { seed: string, absSeed: number | null, pass: boolean, metric: string }[]>}
 */
export function seedResults(rows, tokens, md = readUpgradeTodo()) {
  /** @type {Record<string, any[]>} */
  const out = {};
  const mine = (/** @type {string} */ id) =>
    rows.filter((r) => r.block === id).sort((a, b) => (a.coords?.[3] ?? 0) - (b.coords?.[3] ?? 0));
  const fail = (/** @type {Row} */ r, /** @type {string} */ m) => ({
    seed: seedLabel(r, tokens),
    absSeed: r.seed ?? null,
    pass: false,
    metric: m,
  });
  for (const c of seedBaselines(md)) {
    out[c.id] = mine(c.id).map((r) => {
      if (r.status !== 'ok' || !r.output) return fail(r, `error: ${r.error ?? 'no output'}`);
      const x = c.check(r.output.stdout, r.output.stderr);
      return {
        seed: seedLabel(r, tokens),
        absSeed: r.seed ?? null,
        pass: x.pass,
        metric: x.metric,
      };
    });
  }
  for (const e of seedExperiments(md)) {
    out[e.id] = mine(e.id).map((r) => {
      if (r.status !== 'ok') return fail(r, `error: ${r.error ?? 'error'}`);
      if (Number(r.overflow) > 0) return fail(r, `buffer overflow (${r.overflow})`);
      const x = e.check(r);
      return {
        seed: seedLabel(r, tokens),
        absSeed: r.seed ?? null,
        pass: x.pass,
        metric: words(x.metrics),
      };
    });
  }
  return out;
}
/**
 * SEEDS check: per-seed outcomes per test; passes when every test has a row
 * for every seed and no test's outcome depends on the seed.
 * @param {Row[]} rows @param {{ seeds?: import('../registry.js').Seeds | null }} [ctx]
 */
export function checkSeeds(rows, ctx = {}, md = readUpgradeTodo()) {
  const tokens = seedTokens(ctx);
  const res = seedResults(rows, tokens, md);
  /** @type {Record<string, string>} */
  const metrics = {};
  const dependent = [],
    missing = [];
  for (const [id, rs] of Object.entries(res)) {
    metrics[id] = rs.map((r) => `${r.seed}${r.pass ? '✓' : '✗'}`).join(' ');
    if (rs.length !== tokens.length) missing.push(`${id} (${rs.length}/${tokens.length} rows)`);
    else if (new Set(rs.map((r) => r.pass)).size > 1) dependent.push(id);
  }
  const lines = Object.entries(res).flatMap(([id, rs]) =>
    rs.map((r) => `${id} seed ${r.seed} (${r.absSeed}): ${r.pass ? 'PASS' : 'FAIL'} ${r.metric}`),
  );
  const head = [
    missing.length ? `missing rows: ${missing.join(', ')}` : '',
    `seed-dependent: ${dependent.join(', ') || 'none'}`,
  ]
    .filter(Boolean)
    .join('; ');
  return {
    pass: !missing.length && !dependent.length,
    metrics,
    expected: { summary: 'same outcome for every seed' },
    detail: [head, ...lines].join('\n  '),
  };
}
