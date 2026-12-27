#!/usr/bin/env node
/**
 * Task 5.35 (G38) diagnosis of the old 3D-LEPS block: run the T5 (`knallgas`,
 * spark at frame 10, 3000 frames after), T9 (`h2_f2`, spark at 40, 500 after)
 * and T29 (`h2_cl2`, Photolysis at 10, 20000 after) scenes on seeds +0..+5
 * (catalog seed + k, as the seed sweep) under each `qas_sim --leps-block`
 * split, or a `--leps-cons` K table (mode `cons:<table>`), and print the
 * T5/T9/T29 product counts. Diagnostics only (docs/physics-leps-cons.md).
 *
 *   node scripts/diag/leps-block.js <out.tsv> [mode;mode...] [--scenes a,b] [--config c] [--seeds n]
 *
 * Modes: legacy (no flag), off, grad, nc, nc-ab, nc-bc, all, cons:<A-B-C=K,...>.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const BIN = 'wasm-kernel/target/release/qas_sim';
const args = process.argv.slice(2);
const out = args[0];
const modes = (
  args[1] && !args[1].startsWith('--') ? args[1] : 'legacy;off;grad;nc;nc-ab;nc-bc;all'
).split(';');
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const scenes = opt('--scenes', 'knallgas,h2_f2,h2_cl2').split(',');
const config = opt('--config', 'baseline');
const seedsN = +opt('--seeds', '6');
const SC = {
  knallgas: { seed: 11, argv: ['3010', '--spark-at', '10', '--reaction', '--molecules'] },
  h2_f2: { seed: 11, argv: ['540', '--spark-at', '40', '--bonds', '--molecules'] },
  h2_cl2: { seed: 29, argv: ['20010', '--spark-at', '10', '--molecules'] },
};
const jobs = [];
for (const m of modes)
  for (const s of scenes) for (let k = 0; k < seedsN; k++) jobs.push({ m, s, k });
const runOne = (j) =>
  new Promise((res) => {
    const a = [
      j.s,
      ...SC[j.s].argv,
      '--seed',
      String(SC[j.s].seed + j.k),
      '--no-timing',
      '--config',
      config,
    ];
    if (j.m.startsWith('cons:')) a.push('--leps-cons', j.m.slice(5));
    else if (j.m !== 'legacy') a.push('--leps-block', j.m);
    const p = spawn(BIN, a, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('close', () => {
      const bt = /bond types\s+=\s+(.*)/.exec(err)?.[1] ?? '';
      const bs = /^\s+bonds\s+(.*)$/m.exec(err)?.[1] ?? '';
      const mol = /molecules\s+(.*)/.exec(err)?.[1] ?? '';
      res({ ...j, bt, bs, mol });
    });
  });
const results = [];
let next = 0;
const worker = async () => {
  while (next < jobs.length) {
    const j = jobs[next++];
    results.push(await runOne(j));
  }
};
await Promise.all(Array.from({ length: 10 }, worker));
const cnt = (str, key) => {
  const m = new RegExp(`(?:^|\\s)${key}:(\\d+)`).exec(str);
  return m ? +m[1] : 0;
};
const lines = ['mode\tscene\tseed\tmetric\tmolecules'];
results.sort(
  (a, b) => modes.indexOf(a.m) - modes.indexOf(b.m) || a.s.localeCompare(b.s) || a.k - b.k,
);
for (const r of results) {
  let metric = '';
  if (r.s === 'knallgas')
    metric = `oh=${cnt(r.bt, 'OH')} oo=${cnt(r.bt, 'OO')} hh=${cnt(r.bt, 'HH')} H2O=${cnt(r.mol, 'H2O')}`;
  if (r.s === 'h2_f2') metric = `HF=${cnt(r.bs, 'FH')} FF=${cnt(r.bs, 'FF')} HH=${cnt(r.bs, 'HH')}`;
  if (r.s === 'h2_cl2')
    metric = `HCl=${cnt(r.mol, 'HCl')} H2=${cnt(r.mol, 'H2')} Cl2=${cnt(r.mol, 'Cl2')}`;
  lines.push(`${r.m}\t${r.s}\t+${r.k}\t${metric}\t${r.mol}`);
}
writeFileSync(out, lines.join('\n') + '\n');
console.log(lines.join('\n'));
