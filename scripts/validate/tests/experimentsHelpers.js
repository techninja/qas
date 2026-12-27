/**
 * Shared helpers of the experiment tests: boxes, map counts, bond readers,
 * and the one-row check wrapper (split from experiments.js).
 * @module scripts/validate/tests/experimentsHelpers
 */

/** @typedef {Record<string, any>} Row */
/** @typedef {{ pass: boolean, metrics: Record<string, unknown>, expected: Record<string, unknown>, detail?: string }} Result */
/** Default spark frame of `methane_burn`, `sodium_water`, and `knallgas`. */
export const SPARK_D = 10;
/** Periodic box (width, height, depth in pm) of scenes whose positions a test reads. */
export const BOXES = Object.freeze({
  nacl_water: [2000, 1200, 400],
  argon_cluster: [3200, 3200, 3200],
});
/** Count of map `m` at `key` (0 if absent). @param {Record<string, number> | undefined} m @param {string} key */
export const n = (m, key) => Number(m?.[key] ?? 0);
/** Reported bonds whose `"A-B"` key has element `el`. @param {Record<string, number>} bonds */
export const bondsWith = (bonds, el) =>
  Object.entries(bonds ?? {}).reduce(
    (s, [k, v]) => s + (k.split('-').includes(el) ? Number(v) : 0),
    0,
  );
/** Largest number of H bonded to one F, from `atoms.final` and `bond_list`. */
export function maxHPerF(row) {
  const el = new Map((row.atoms?.final ?? []).map((a) => [a.i, a.el]));
  /** @type {Map<number, number>} */
  const per = new Map();
  for (const a of row.atoms?.final ?? []) if (a.el === 'F') per.set(a.i, 0);
  for (const { i, j } of row.bond_list ?? []) {
    for (const [f, h] of [
      [i, j],
      [j, i],
    ])
      if (el.get(f) === 'F' && el.get(h) === 'H') per.set(f, (per.get(f) ?? 0) + 1);
  }
  return per.size ? Math.max(...per.values()) : 0;
}
/**
 * Wrap a one-row check: fail on a missing row or on buffer overflow.
 * @param {(row: Row) => Result} f
 */
export const oneRow = (f) => (/** @type {Row[]} */ rows) => {
  const row = rows.find((r) => r.block === 'run');
  if (!row)
    return { pass: false, metrics: {}, expected: {}, detail: 'no Matrix_Row for block run' };
  const r = f(row);
  if (Number(row.overflow) > 0)
    return { ...r, pass: false, detail: `buffer overflow reported (${row.overflow})` };
  return r;
};
/** Frame-0 and final metric of `row.atoms` through `metric`, or a failed result. */
export const initFinal = (row, metric, name, expected) => {
  const a = row.atoms;
  const m0 = a ? metric(a.init) : null,
    m1 = a ? metric(a.final) : null;
  if (m0 === null || m1 === null)
    return { pass: false, metrics: {}, expected, detail: `no ${name} in atoms detail` };
  return { m0, m1 };
};
