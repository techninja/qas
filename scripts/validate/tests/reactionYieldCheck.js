/** Product-yield result checks split from reactionYield.js. */
import { n } from './experimentsHelpers.js';
import { expectation, YIELD_SEEDS } from './reactionYield.js';

/** `{k: v}` as `k:v` words. @param {Record<string, number>} m */
const words = (m) =>
  Object.entries(m ?? {})
    .map(([k, v]) => `${k}:${v}`)
    .join(' ');
const bad = (/** @type {Record<string, any>} */ r) =>
  r.status !== 'ok' || Number(r.overflow) > 0
    ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`
    : '';

/**
 * Check one definition: Σ product over the `runs` ≥ floor, every run `ok`,
 * and with `control: 'gate'` every `ctls` row keeps the initial reactant
 * counts (`'report'`: the same count, reported, not gating).
 * @param {YieldDef} def @param {Record<string, any>[]} runs @param {Record<string, any>[]} [ctls]
 */
export function checkYield(def, runs, ctls = []) {
  const { lambda, range, floor } = expectation(def);
  const p = def.product;
  const counts = runs.map((r) => n(r.products, p));
  const total = counts.reduce((a, b) => a + b, 0);
  const errs = [...runs, ...ctls].map(bad).filter(Boolean);
  const intact = (/** @type {Record<string, any>} */ r) =>
    Object.entries(def.reactants).every(([k, v]) => n(r.products, k) === v);
  const ctlOk = ctls.filter(intact).length;
  const gating = def.control === 'gate';
  const missing =
    runs.length !== YIELD_SEEDS.length || (def.control && ctls.length !== YIELD_SEEDS.length);
  const yieldOk = total >= floor;
  const pass = !missing && !errs.length && yieldOk && (!gating || ctlOk === ctls.length);
  /** @type {Record<string, unknown>} */
  const metrics = {
    [`${p}_per_seed`]: counts.join(','),
    [`${p}_total`]: total,
    floor,
    expected_total: +lambda.toPrecision(4),
    yield_ratio: lambda > 0 ? +(total / lambda).toPrecision(3) : null,
    [`${p}_per_photolysed`]: +(total / (YIELD_SEEDS.length * def.photolysed)).toPrecision(3),
  };
  if (def.control) {
    metrics.control_intact = `${ctlOk}/${ctls.length}`;
    metrics[`control_${p}`] = ctls.map((r) => n(r.products, p)).join(',');
  }
  const note = gating ? '' : ' (reported, not gating)';
  const expected = {
    [p]: `Σ over seeds ${YIELD_SEEDS.join(',')} ≥ ${floor} (mechanism ${lambda.toFixed(1)}, 95% ${range.join('–')}) ${def.frames} frames after ignition at ${def.bath} K`,
    ...(def.control
      ? { control: `no ignition: ${words(def.reactants)} on every seed${note}` }
      : {}),
  };
  const lines = runs.map(
    (r, i) => `${def.scene} seed ${r.seed}: ${p} ${counts[i]} {${words(r.products)}}`,
  );
  for (const r of ctls)
    lines.push(
      `${def.scene} no ignition${note} seed ${r.seed}: ${intact(r) ? 'intact' : 'REACTED'} {${words(r.products)}}`,
    );
  const why = [
    missing && 'missing rows',
    ...errs,
    !yieldOk && `${p} ${total} < ${floor}`,
    gating && ctlOk < ctls.length && `no-ignition reactants lost on ${ctls.length - ctlOk} seed(s)`,
  ].filter(Boolean);
  return {
    pass,
    metrics,
    expected,
    detail: [why.length ? `FAIL ${why.join('; ')}` : 'PASS', ...lines].join('\n  '),
  };
}

/**
 * Rows of a matrix-backed definition by block id (`run`, `ctl`), seed order.
 * @param {Record<string, any>[]} rows @param {string} [prefix] - Block id prefix (e.g. `k3d_`).
 */
export function splitRows(rows, prefix = '') {
  const of = (/** @type {string} */ id) =>
    rows
      .filter((r) => r.block === `${prefix}${id}`)
      .sort((a, b) => Number(a.seed) - Number(b.seed));
  return { runs: of('run'), ctls: of('ctl') };
}
