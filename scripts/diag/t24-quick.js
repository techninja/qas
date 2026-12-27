#!/usr/bin/env node
/**
 * Quick T24 loop (task 24.5): per-seed H2O on `knallgas` (seeds +0..+5) and
 * optionally `knallgas_3d` (first N seeds), spark at frame 10, 3010 frames,
 * straight from the release `qas_sim` binary (build it first:
 * `cargo build --release --features cli --bin qas_sim` in `wasm-kernel/`).
 *
 *   node scripts/diag/t24-quick.js water-fix water-fix-2 [--3d 2] [--bath 298] [--gamma g] [--frames 3010]
 *
 * Diagnostic only; the authoritative check is `npm run sweep` + T24.
 */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
const BIN = new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url).pathname;
const SEED = { knallgas: 11, knallgas_3d: 24 };
const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf(k);
  if (i < 0) return d;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const n3d = Number(opt('--3d', 0));
const bath = opt('--bath', null);
const gamma = opt('--gamma', null);
const frames = opt('--frames', '3010');
const nk = Number(opt('--seeds', 6));
const presets = argv;
/** @param {string[]} args */
function sim(args) {
  return new Promise((res) => {
    const p = spawn(BIN, args);
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.stdout.on('data', () => {});
    p.on('close', () => res(err));
  });
}
const jobs = [];
for (const preset of presets)
  for (const [scene, ns] of [
    ['knallgas', nk],
    ['knallgas_3d', n3d],
  ])
    for (let s = 0; s < ns; s++) jobs.push({ preset, scene, s });
const out = new Map();
let next = 0;
async function worker() {
  while (next < jobs.length) {
    const j = jobs[next++];
    const args = [
      j.scene,
      frames,
      '--config',
      j.preset,
      '--spark-at',
      '10',
      '--seed',
      String(SEED[j.scene] + j.s),
      '--molecules',
      '--no-timing',
    ];
    if (bath) args.push('--bath', bath);
    if (gamma) args.push('--gamma', gamma);
    const err = await sim(args);
    const mol = err.match(/molecules\s+(.*)/)?.[1] ?? '';
    const p = Object.fromEntries(
      mol
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((t) => t.split(':'))
        .map(([f, c]) => [f, +c]),
    );
    out.set(`${j.preset}|${j.scene}|${j.s}`, p);
  }
}
await Promise.all(Array.from({ length: Math.max(1, cpus().length - 1) }, worker));
for (const preset of presets) {
  for (const [scene, ns] of [
    ['knallgas', nk],
    ['knallgas_3d', n3d],
  ]) {
    if (!ns) continue;
    const ps = Array.from({ length: ns }, (_, s) => out.get(`${preset}|${scene}|${s}`));
    const h2o = ps.map((p) => p.H2O ?? 0);
    const mean = h2o.reduce((a, b) => a + b, 0) / ns;
    const agg = {};
    for (const p of ps)
      for (const [f, c] of Object.entries(p)) if (f !== 'H2O') agg[f] = (agg[f] ?? 0) + c / ns;
    const top = Object.entries(agg)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([f, c]) => `${f}=${c.toFixed(1)}`)
      .join(' ');
    console.log(
      `${preset.padEnd(22)} ${scene.padEnd(12)} H2O ${h2o.join(',').padEnd(22)} mean ${mean.toFixed(2).padStart(5)} min ${Math.min(...h2o)}  | ${top}`,
    );
  }
}
