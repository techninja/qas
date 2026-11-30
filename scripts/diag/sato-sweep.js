#!/usr/bin/env node
/**
 * O Sato Path_Profile sweep (task 3.3, `leps-oh`): for each candidate
 * `KernelConfig.sato_o` = (k_s0, k_ang, cos θ_s), run
 * `qas_sim --path-profile <rx> --config <base> --sato-o k0,kang,cos` for
 * `oh_h2`, `o_h2` and `h_h2` and report each barrier against its
 * Reference_Tolerance band (HTBH38/08, `reference/realism.v1.json`; band =
 * uncertainty + 5 % of the reference).
 *
 *   node scripts/diag/sato-sweep.js [--config baseline] [--jobs 4]
 *
 * Writes a TSV to stdout and `.check/sweeps/sato-o-<UTC>.tsv`. Diagnostic
 * only: `--sato-o` changes nothing outside `--path-profile`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { run } from '../validate/harness.js';

const argv = process.argv.slice(2);
const opt = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 ? argv[i + 1] : d;
};
const base = opt('--config', 'baseline');
const jobs = Number(opt('--jobs', '4'));

/** Barrier references (kJ/mol): value, uncertainty; band = u + 5 % · ref. */
const REF = { oh_h2: [20.5, 0.84], h_h2: [40.17, 0.08], o_h2: [53.85, 0.96] };
const band = (rx) => REF[rx][1] + 0.05 * REF[rx][0];
const LEGACY = [0.18, 0.25, -0.2505];
const K0 = [0, 0.05, 0.1, 0.18, 0.25, 0.35, 0.5];
const SHAPE = [
  [0.25, -0.2505],
  [1.0, -0.2505],
  [0.08, -1.0],
];
const sets = [LEGACY, ...K0.flatMap((k) => SHAPE.map(([a, c]) => [k, a, c]))].filter(
  (s, i, all) => all.findIndex((t) => t.join() === s.join()) === i,
);

/** @returns {Promise<{barrier: number, reaction: number}>} */
async function profile(rx, s) {
  const args = ['--path-profile', rx, '--config', base];
  if (s) args.push('--sato-o', s.join(','));
  const { stdout } = await run(args);
  const m = stdout.match(/# barrier_kj=(\S+) reaction_kj=(\S+)/);
  if (!m) throw new Error(`no barrier line for ${rx} ${s}`);
  return { barrier: Number(m[1]), reaction: Number(m[2]) };
}

/** Run `fns` with at most `n` in flight; results in input order. */
async function pool(fns, n) {
  const out = new Array(fns.length);
  let next = 0;
  const worker = async () => {
    while (next < fns.length) {
      const i = next++;
      out[i] = await fns[i]();
    }
  };
  await Promise.all(Array.from({ length: n }, worker));
  return out;
}

// h_h2 has no O, so it does not depend on sato_o: one run.
const hh = await profile('h_h2', null);
const tasks = sets.flatMap((s) => ['oh_h2', 'o_h2'].map((rx) => () => profile(rx, s)));
const res = await pool(tasks, jobs);

const fmt = (rx, b) => {
  const d = b - REF[rx][0];
  return [b.toFixed(2), d.toFixed(2), Math.abs(d) <= band(rx) ? 'in' : 'out'];
};
const head = ['k0', 'kang', 'cos', 'oh_h2', 'd_oh', 'oh', 'o_h2', 'd_o', 'o', 'h_h2', 'd_h', 'h'];
const rows = sets.map((s, i) => {
  const [oh, o] = [res[2 * i], res[2 * i + 1]];
  return [...s, ...fmt('oh_h2', oh.barrier), ...fmt('o_h2', o.barrier), ...fmt('h_h2', hh.barrier)];
});
const tsv = [
  `# base=${base} bands: oh_h2 ±${band('oh_h2').toFixed(2)} o_h2 ±${band('o_h2').toFixed(2)} h_h2 ±${band('h_h2').toFixed(2)}`,
  head.join('\t'),
  ...rows.map((r) => r.join('\t')),
].join('\n');
console.log(tsv);
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
mkdirSync('.check/sweeps', { recursive: true });
writeFileSync(`.check/sweeps/sato-o-${stamp}.tsv`, `${tsv}\n`);
const best = rows
  .map((r, i) => ({ s: sets[i], d: Math.abs(Number(r[4])) }))
  .sort((a, b) => a.d - b.d)[0];
console.log(`# closest oh_h2: sato_o=${best.s.join(',')} |d|=${best.d.toFixed(2)}`);
