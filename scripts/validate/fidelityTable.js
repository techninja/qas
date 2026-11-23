/**
 * `BOND_TABLE` correction metrics of the `bond_table` Fidelity_Report
 * (Req 21.4, 21.5, task 19.3). No simulation: each variant's effective pair
 * table is `BOND_TABLE` with the preset's `pair_overrides` from
 * `wasm-kernel/src/physics/config.rs` applied (the same cells the kernel
 * replaces). For every pair whose entry differs between the two variants,
 * the report gets one Realism_Metric per like-kind audited quantity (r0, De,
 * ω = α·√(2De/μ)), so the verdict reflects the corrected quantity.
 * @module scripts/validate/fidelityTable
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOND_TABLE } from '../../src/data/elements.js';
import { harmonicWavenumber } from './metrics.js';
import { ATOMIC_WEIGHTS, LIKE_KINDS, pairElements, pairEntry } from './tests/realism.js';
import { ROOT } from '../toolchain/probe.js';
export const CONFIG_RS = join(ROOT, 'wasm-kernel', 'src', 'physics', 'config.rs');
/** Table key of each `PairField`. */
const FIELD = { De: 'De', R0: 'r0', Alpha: 'alpha' };
/**
 * `pair_overrides` of every preset literal in `config.rs`
 * (`KernelConfig { name: "x", pair_overrides: &[po("A", "B", PairField::F, v), …], … }`).
 * @param {string} src @returns {Record<string, { a: string, b: string, field: string, value: number }[]>}
 */
export function parsePresetOverrides(src) {
  /** @type {Record<string, any[]>} */
  const out = {};
  /** @type {Record<string, string>} Named slices: `const X: &[PairOverride] = &[…];` */
  const named = Object.fromEntries(
    [...src.matchAll(/const\s+(\w+):\s*&\[PairOverride\]\s*=\s*&\[([^\]]*)\]/g)].map((m) => [
      m[1],
      m[2],
    ]),
  );
  for (const m of src.matchAll(
    /name:\s*"([^"]+)"(?:(?!name:)[\s\S])*?pair_overrides:\s*(?:&\[([^\]]*)\]|([A-Z_][A-Z0-9_]*))/g,
  ))
    out[m[1]] = [
      ...(m[2] ?? named[m[3]] ?? '').matchAll(
        /po\(\s*"(\w+)",\s*"(\w+)",\s*PairField::(\w+),\s*([-\d.eE+]+)\s*\)/g,
      ),
    ].map(([, a, b, f, v]) => ({
      a,
      b,
      field: FIELD[/** @type {keyof FIELD} */ (f)],
      value: Number(v),
    }));
  return out;
}
let cached = /** @type {ReturnType<typeof parsePresetOverrides> | null} */ (null);
/** Overrides of preset `name` (none for presets without any or unknown names). @param {string} name */
export const presetOverrides = (
  name,
  all = (cached ??= parsePresetOverrides(readFileSync(CONFIG_RS, 'utf8'))),
) => all[name] ?? [];
/** `BOND_TABLE` key of an element pair (the plain key; `-single` variants are not pair-table rows). */
export const tableKey = (/** @type {string} */ a, /** @type {string} */ b, table = BOND_TABLE) =>
  Object.keys(table).find(
    (k) => !k.endsWith('-single') && [a, b].sort().join() === pairElements(k).sort().join(),
  ) ?? null;
/** `BOND_TABLE` with the overrides applied. @param {{ a: string, b: string, field: string, value: number }[]} overrides */
export function effectiveTable(overrides, table = BOND_TABLE) {
  /** @type {Record<string, { De: number, r0: number, alpha: number }>} */
  const t = Object.fromEntries(Object.entries(table).map(([k, v]) => [k, { ...v }]));
  for (const o of overrides) {
    const k = tableKey(o.a, o.b, table);
    if (k) t[k][/** @type {'De'} */ (o.field)] = o.value;
  }
  return t;
}
const QUANT = {
  r0: (p) => p.r0,
  De: (p) => p.De,
  omega: (p, a, b) => harmonicWavenumber(p.alpha, p.De, ATOMIC_WEIGHTS[a], ATOMIC_WEIGHTS[b]),
};
/**
 * Metric definitions (`fidelityMetrics.MetricDef` with `block: null` and
 * `compute(rows, preset)`) for the pairs whose entries differ between the two
 * presets.
 * @param {string[]} presets - [baseline, candidate]. @param {any} doc - Reference_Dataset.
 * @param {(name: string) => any[]} [overridesOf]
 */
export function tableMetrics(presets, doc, overridesOf = presetOverrides) {
  const [tb, tc] = presets.map((p) => effectiveTable(overridesOf(p)));
  const pairs = Object.keys(tb).filter((k) =>
    ['De', 'r0', 'alpha'].some((f) => tb[k][f] !== tc[k][f]),
  );
  const byPreset = Object.fromEntries(presets.map((p, i) => [p, i ? tc : tb]));
  return pairs.flatMap((pair) => {
    const [a, b] = pairElements(pair);
    return /** @type {const} */ (['r0', 'De', 'omega']).flatMap((q) => {
      const e = pairEntry(doc, pair, q);
      if (!LIKE_KINDS[q].includes(e.kind)) return [];
      return [
        {
          id: `table.${pair}.${q}`,
          ref: e.id,
          block: null,
          compute: (/** @type {any} */ _rows, /** @type {string} */ preset) =>
            byPreset[preset] ? QUANT[q](byPreset[preset][pair], a, b) : null,
        },
      ];
    });
  });
}
/** Pairs evaluated by `tableMetrics` metric ids. @param {{ id: string }[]} defs */
export const evaluatedPairs = (defs) => [...new Set(defs.map((d) => d.id.split('.')[1]))];
