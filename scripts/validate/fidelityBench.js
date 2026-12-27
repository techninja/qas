/**
 * Charge_Model cost table of the `--phase B` Fidelity_Report (task 5.34.5,
 * Req 26.1, 26.2): T48 writes `.check/t534/bench.json` (per preset the
 * median frame time, its ratio to `baseline`, the Charge_Model and
 * Electrostatics_Solver fractions, and the mean CG and adjoint iterations
 * per solve); the task 5.27 report reads it after its own T48 run so the
 * `sqe-dsf` vs `eeqbc-dsf` decision sees both costs side by side.
 * @module scripts/validate/fidelityBench
 */
import { readFileSync } from 'node:fs';
import { T48_JSON } from './tests/phaseBT48.js';
/** Presets the Charge_Model decision compares. */
export const BENCH_PRESETS = Object.freeze(['baseline', 'sqe-dsf', 'eeqbc-dsf']);
/** Fields every preset row must hold. */
export const BENCH_FIELDS = Object.freeze([
  'mean_ms',
  'ratio',
  'charge_frac',
  'elec_frac',
  'cg_iters',
  'adj_iters',
]);
const defaultRead = (/** @type {string} */ p) => readFileSync(p, 'utf8');
/**
 * Read and check the T48 table. Never throws: a missing file is
 * `status: 'missing'`, bad JSON or a missing preset/field `status: 'invalid'`.
 * @param {{ path?: string, read?: (path: string) => string }} [deps]
 */
export function loadChargeModelBench({ path = T48_JSON, read = defaultRead } = {}) {
  let text;
  try {
    text = read(path);
  } catch (e) {
    return { status: 'missing', path, detail: e instanceof Error ? e.message : String(e) };
  }
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    return { status: 'invalid', path, detail: `bad JSON: ${e instanceof Error ? e.message : e}` };
  }
  const bad = BENCH_PRESETS.flatMap((p) =>
    BENCH_FIELDS.filter((k) => !Number.isFinite(doc?.presets?.[p]?.[k])).map((k) => `${p}.${k}`),
  );
  if (bad.length)
    return { status: 'invalid', path, detail: `missing or non-numeric: ${bad.join(', ')}` };
  const presets = Object.fromEntries(
    BENCH_PRESETS.map((p) => [
      p,
      Object.fromEntries(BENCH_FIELDS.map((k) => [k, doc.presets[p][k]])),
    ]),
  );
  return {
    status: 'ok',
    path,
    scene: doc.scene,
    frames: doc.frames,
    reps: doc.reps,
    method: doc.method,
    presets,
  };
}
const pct = (/** @type {number} */ x) => `${(100 * x).toFixed(1)}%`;
/**
 * Markdown lines of the cost table. @param {any} b - `loadChargeModelBench` result.
 * @returns {string[]}
 */
export function benchSection(b) {
  const L = ['', '### Charge_Model cost (T48, `.check/t534/bench.json`)', ''];
  if (!b || b.status !== 'ok') {
    L.push(
      `- Not available (${b?.status ?? 'not read'}${b?.detail ? `: ${String(b.detail).replace(/\|/g, '/')}` : ''}); run \`node scripts/validate.js T48\`.`,
    );
    return L;
  }
  L.push(
    `\`${b.scene}\` --bench, ${b.reps} interleaved rounds × ${b.frames} frames, medians.`,
    '',
    '| Preset | Frame ms | × baseline | Charge_Model | Electrostatics_Solver | CG iters/solve | Adjoint iters/solve |',
    '|---|---|---|---|---|---|---|',
  );
  for (const [p, r] of Object.entries(b.presets))
    L.push(
      `| ${p} | ${r.mean_ms} | ${r.ratio} | ${pct(r.charge_frac)} | ${pct(r.elec_frac)} | ${r.cg_iters} | ${r.adj_iters} |`,
    );
  const shared = Object.entries(b.presets)
    .filter(([, r]) => r.charge_frac > 0 && r.elec_frac === 0)
    .map(([p]) => p);
  if (shared.length)
    L.push(
      '',
      `${shared.join(', ')}: Electrostatics_Solver 0 % because its Coulomb pass runs inside the Charge_Model kernel loop, so the Charge_Model fraction includes it.`,
    );
  return L;
}
