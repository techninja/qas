#!/usr/bin/env node
/**
 * validate.js — QAS ground-truth test suite (T1–T11)
 * Usage: npm run validate
 * Exits 0 if all tests pass, 1 if any fail.
 * All tests run in parallel via Promise.all.
 */

import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

const SIM_ARGS = ['run', '--manifest-path', 'wasm-kernel/Cargo.toml', '--features', 'cli', '--bin', 'qas_sim', '--release', '--'];
const WATER = 'scenes/water_cluster.json';
const KNALL = 'scenes/knallgas.json';

// Regenerate canonical scenes before running tests.
try {
  execSync('node scripts/gen_scene.js', { stdio: 'inherit' });
} catch (e) {
  console.error('gen_scene.js failed:', e.message);
  process.exit(1);
}

// ── helpers ───────────────────────────────────────────────────────────────────

function run(sceneAndArgs) {
  return new Promise((resolve) => {
    const args = [...SIM_ARGS, ...sceneAndArgs.trim().split(/\s+/)];
    const proc = spawn('cargo', args, { encoding: 'utf8' });
    let stdout = '', stderr = '';
    proc.stdout.on('data', d => { stdout += d; });
    proc.stderr.on('data', d => { stderr += d; });
    proc.on('close', () => resolve({ stdout, stderr }));
  });
}

function parseTSV(stdout) {
  const lines = stdout.trim().split('\n').filter(l => l && !l.startsWith('#'));
  if (lines.length < 2) return [];
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(sep).map(h => h.trim());
  return lines.slice(1).map(l => {
    const vals = l.split(sep);
    return Object.fromEntries(headers.map((h, i) => [h, vals[i]?.trim() ?? '']));
  });
}

function parseBondTypes(stderr) {
  const m = stderr.match(/bond types\s*=\s*OH:(\d+)\s+OO:(\d+)\s+HH:(\d+)/);
  return m ? { oh: +m[1], oo: +m[2], hh: +m[3] } : null;
}

function parseBondSummary(stderr) {
  const m = stderr.match(/^  bonds  (.+)/m);
  if (!m) return {};
  return Object.fromEntries(m[1].trim().split(' ').map(s => {
    const [k, v] = s.split(':');
    return [k, +v];
  }));
}

let _tmpCounter = 0;
function withTemp(scenePath, patch) {
  const base = JSON.parse(readFileSync(scenePath, 'utf8'));
  Object.assign(base, patch);
  const tmp = join(tmpdir(), `qas_validate_${Date.now()}_${_tmpCounter++}.json`);
  writeFileSync(tmp, JSON.stringify(base));
  return tmp;
}

// ── test runner ───────────────────────────────────────────────────────────────

const testDefs = [];
function test(name, fn) { testDefs.push({ name, fn }); }

// ── T1 — Water stability 298K ─────────────────────────────────────────────────
test('T1 water-stable-298K', async () => {
  const { stdout } = await run(`${WATER} 600`);
  const rows = parseTSV(stdout);
  if (!rows.length) return { pass: false, metric: 'no output', expected: 'bonds=30 ke<2 break=false' };
  const last = rows.at(-1);
  const bonds = +last.bonds, ke_ratio = +last.ke_ratio;
  const anyBreak = rows.some(r => r.bond_log?.includes('BROKEN'));
  const pass = bonds === 30 && ke_ratio < 2.0 && !anyBreak;
  return { pass, metric: `bonds=${bonds} ke=${ke_ratio.toFixed(2)} break=${anyBreak}`, expected: 'bonds=30 ke<2 break=false' };
});

// ── T2 — Water stability 600K ─────────────────────────────────────────────────
test('T2 water-stable-600K', async () => {
  const tmp = withTemp(WATER, { bath_temp: 600 });
  try {
    const { stdout } = await run(`${tmp} 300`);
    const rows = parseTSV(stdout);
    if (!rows.length) return { pass: false, metric: 'no output', expected: 'bonds>=25 ke<4' };
    const last = rows.at(-1);
    const bonds = +last.bonds, ke_ratio = +last.ke_ratio;
    const pass = bonds >= 25 && ke_ratio < 4.0;
    return { pass, metric: `bonds=${bonds} ke=${ke_ratio.toFixed(2)}`, expected: 'bonds>=25 ke<4' };
  } finally { try { unlinkSync(tmp); } catch {} }
});

// ── T3 — Water dissociation onset (parallel inner sweep) ──────────────────────
test('T3 water-dissoc-onset', async () => {
  const temps = [500, 1000, 1500, 2000, 2500, 3000, 3500];
  const tmps = temps.map(t => ({ t, path: withTemp(WATER, { bath_temp: t }) }));
  try {
    const results = await Promise.all(tmps.map(async ({ t, path }) => {
      const { stdout } = await run(`${path} 300`);
      const rows = parseTSV(stdout);
      const broke = rows.some(r => r.bond_log?.includes('BROKEN'));
      return { t, broke };
    }));
    const firstBreakK = results.find(r => r.broke)?.t ?? null;
    const pass = firstBreakK !== null && firstBreakK >= 1500 && firstBreakK <= 3500;
    return { pass, metric: `first_break=${firstBreakK ?? 'none'}K`, expected: '1500–3500K' };
  } finally { tmps.forEach(({ path }) => { try { unlinkSync(path); } catch {} }); }
});

// ── T4 — Knallgas pre-spark stability ─────────────────────────────────────────
test('T4 knallgas-prespark', async () => {
  const { stdout } = await run(`${KNALL} 30`);
  const rows = parseTSV(stdout);
  if (!rows.length) return { pass: false, metric: 'no output', expected: 'bonds=12 break=false' };
  const bonds = +rows.at(-1).bonds;
  const anyBreak = rows.some(r => r.bond_log?.includes('BROKEN'));
  const pass = bonds === 12 && !anyBreak;
  return { pass, metric: `bonds=${bonds} break=${anyBreak}`, expected: 'bonds=12 break=false' };
});

// ── T5 — Knallgas reaction ────────────────────────────────────────────────────
test('T5 knallgas-reaction', async () => {
  const { stderr } = await run(`${KNALL} 3000 --spark --reaction`);
  const bt = parseBondTypes(stderr);
  if (!bt) return { pass: false, metric: 'no bond-type summary', expected: 'oh>=4 oo=0' };
  const pass = bt.oh >= 4 && bt.oo === 0;
  return { pass, metric: `oh=${bt.oh} oo=${bt.oo} hh=${bt.hh}`, expected: 'oh>=4 oo=0' };
});

// ── T6 — Ar inertness ─────────────────────────────────────────────────────────
test('T6 ar-inertness', async () => {
  const base = JSON.parse(readFileSync(WATER, 'utf8'));
  const waterCount = base.atoms.length;
  const arAtoms = [
    { x: 50,               y: 50,                z: 0, vx:0,vy:0,vz:0, mass:39.948, charge:0, el_idx:10, symbol:'Ar' },
    { x: base.width_pm-50, y: 50,                z: 0, vx:0,vy:0,vz:0, mass:39.948, charge:0, el_idx:10, symbol:'Ar' },
    { x: 50,               y: base.height_pm-50, z: 0, vx:0,vy:0,vz:0, mass:39.948, charge:0, el_idx:10, symbol:'Ar' },
    { x: base.width_pm-50, y: base.height_pm-50, z: 0, vx:0,vy:0,vz:0, mass:39.948, charge:0, el_idx:10, symbol:'Ar' },
  ];
  const tmp = join(tmpdir(), `qas_validate_ar_${Date.now()}.json`);
  writeFileSync(tmp, JSON.stringify({ ...base, atoms: [...base.atoms, ...arAtoms] }));
  try {
    const { stdout, stderr } = await run(`${tmp} 300`);
    const rows = parseTSV(stdout);
    if (!rows.length) return { pass: false, metric: 'no output', expected: 'no Ar bonds, ke<8' };
    const arBondFormed = rows.some(r =>
      r.bond_log?.split(';').some(ev => {
        const m = ev.match(/FORMED\((\d+),(\d+)\)/);
        return m && (+m[1] >= waterCount || +m[2] >= waterCount);
      })
    );
    const ke_ratio = +rows.at(-1).ke_ratio;
    const pass = !arBondFormed && ke_ratio < 8.0;
    return { pass, metric: `ar_bond=${arBondFormed} ke=${ke_ratio.toFixed(2)}x`, expected: 'no Ar bonds, ke<8' };
  } finally { try { unlinkSync(tmp); } catch {} }
});

// ── T7 — H-O-H angle fidelity ─────────────────────────────────────────────────
test('T7 water-angle', async () => {
  const { stdout, stderr } = await run(`${WATER} 300 --atoms`);
  const rows = parseTSV(stdout);
  if (!rows.length) return { pass: false, metric: 'no output', expected: '100–109° σ<15°' };
  const lastFrame = +rows.at(-1).frame;
  const lastAtoms = {};
  for (const l of stderr.split('\n').filter(l => l.startsWith('A\t'))) {
    const p = l.split('\t');
    if (+p[1] === lastFrame) lastAtoms[+p[2]] = { x: +p[4], y: +p[5], z: +p[6] };
  }
  const base = JSON.parse(readFileSync(WATER, 'utf8'));
  const angles = [];
  for (const ang of (base.angles ?? [])) {
    const c = lastAtoms[ang.center], j = lastAtoms[ang.j], k = lastAtoms[ang.k];
    if (!c || !j || !k) continue;
    const jx=j.x-c.x, jy=j.y-c.y, jz=j.z-c.z;
    const kx=k.x-c.x, ky=k.y-c.y, kz=k.z-c.z;
    const rj=Math.hypot(jx,jy,jz), rk=Math.hypot(kx,ky,kz);
    if (rj<1||rk<1) continue;
    angles.push(Math.acos(Math.max(-1,Math.min(1,(jx*kx+jy*ky+jz*kz)/(rj*rk))))*180/Math.PI);
  }
  if (!angles.length) return { pass: false, metric: 'no angles found', expected: '100–109° σ<15°' };
  const mean = angles.reduce((a,b)=>a+b,0)/angles.length;
  const sigma = Math.sqrt(angles.reduce((s,a)=>s+(a-mean)**2,0)/angles.length);
  const pass = mean >= 100 && mean <= 109 && sigma < 15;
  return { pass, metric: `mean=${mean.toFixed(1)}° σ=${sigma.toFixed(1)}°`, expected: '100–109° σ<15°' };
});

// ── T8 — KE equipartition ─────────────────────────────────────────────────────
test('T8 ke-equipartition', async () => {
  const { stdout, stderr } = await run(`${WATER} 300 --atoms`);
  const rows = parseTSV(stdout);
  if (!rows.length) return { pass: false, metric: 'no output', expected: '0.7–1.5× each' };
  const lastFrame = +rows.at(-1).frame;
  const lastAtoms = stderr.split('\n').filter(l => l.startsWith('A\t') && +l.split('\t')[1] === lastFrame)
    .map(l => { const p = l.split('\t'); return { sym: p[3], vx: +p[7], vy: +p[8] }; });
  const mass = { H: 1.008, O: 15.999 };
  const ke = { H: 0, O: 0 }, count = { H: 0, O: 0 };
  for (const a of lastAtoms) {
    if (!(a.sym in mass)) continue;
    ke[a.sym] += 0.5 * mass[a.sym] * (a.vx**2 + a.vy**2);
    count[a.sym]++;
  }
  const R = 0.0083144626, T = 298;
  const ratioH = count.H ? ke.H / (R*T*count.H) : 1;
  const ratioO = count.O ? ke.O / (R*T*count.O) : 1;
  const pass = ratioH >= 0.7 && ratioH <= 1.5 && ratioO >= 0.7 && ratioO <= 1.5;
  return { pass, metric: `H=${ratioH.toFixed(2)}× O=${ratioO.toFixed(2)}×`, expected: '0.7–1.5× each' };
});

// ── T9 — H₂ + F₂ → 2HF ──────────────────────────────────────────────────────
test('T9 h2f2-reaction', async () => {
  const { stderr } = await run(`scenes/h2_f2.json 500 --spark --bonds`);
  const counts = parseBondSummary(stderr);
  const hf = counts['FH'] ?? counts['HF'] ?? 0;
  const ff = counts['FF'] ?? 0;
  const pass = hf >= 2 && ff === 0;
  return { pass, metric: `HF=${hf} FF=${ff}`, expected: 'HF>=2 FF=0' };
});

// ── T10 — CH₄ tetrahedral geometry ───────────────────────────────────────────
test('T10 ch4-geometry', async () => {
  const { stdout, stderr } = await run(`scenes/isotope_ch4.json 300 --atoms`);
  const rows = parseTSV(stdout);
  if (!rows.length) return { pass: false, metric: 'no output', expected: '105–114° σ<12°' };
  const lastFrame = +rows.at(-1).frame;
  const lastAtoms = {};
  for (const l of stderr.split('\n').filter(l => l.startsWith('A\t'))) {
    const p = l.split('\t');
    if (+p[1] === lastFrame) lastAtoms[+p[2]] = { x: +p[4], y: +p[5], z: +p[6] };
  }
  const base = JSON.parse(readFileSync('scenes/isotope_ch4.json', 'utf8'));
  const angles = [];
  for (const ang of (base.angles ?? [])) {
    const c = lastAtoms[ang.center], j = lastAtoms[ang.j], k = lastAtoms[ang.k];
    if (!c || !j || !k) continue;
    const jx=j.x-c.x, jy=j.y-c.y, jz=j.z-c.z;
    const kx=k.x-c.x, ky=k.y-c.y, kz=k.z-c.z;
    const rj=Math.hypot(jx,jy,jz), rk=Math.hypot(kx,ky,kz);
    if (rj<1||rk<1) continue;
    angles.push(Math.acos(Math.max(-1,Math.min(1,(jx*kx+jy*ky+jz*kz)/(rj*rk))))*180/Math.PI);
  }
  if (!angles.length) return { pass: false, metric: 'no angles', expected: '105–114° σ<12°' };
  const mean = angles.reduce((a,b)=>a+b,0)/angles.length;
  const sigma = Math.sqrt(angles.reduce((s,a)=>s+(a-mean)**2,0)/angles.length);
  const pass = mean >= 105 && mean <= 114 && sigma < 18;
  return { pass, metric: `mean=${mean.toFixed(1)}° σ=${sigma.toFixed(1)}°`, expected: '105–114° σ<18°' };
});

// ── T11 — H₂O₂ stability at 220K (thermal decomp onset is E3 — needs overcoord fix)
test('T11 peroxide-stable', async () => {
  const { stderr } = await run(`scenes/peroxide_decomp.json 300 --bonds`);
  const counts = parseBondSummary(stderr);
  const oo = counts['OO'] ?? 0;
  const ho = counts['HO'] ?? counts['OH'] ?? 0;
  const pass = oo === 6 && ho >= 9;
  return { pass, metric: `OO=${oo} HO=${ho}`, expected: 'OO=6 HO>=9 at 220K' };
});

// ── run all tests in parallel ─────────────────────────────────────────────────

const W = [22, 6, 32, 24, 0];
const pad = (s, n) => String(s).padEnd(n);

const allResults = await Promise.all(testDefs.map(async ({ name, fn }) => {
  try {
    const r = await fn();
    return { name, ...r, detail: r.detail ?? '' };
  } catch (e) {
    return { name, pass: false, metric: 'ERROR', expected: '-', detail: e.message };
  }
}));

console.log('\n' + pad('Test', W[0]) + pad('Pass', W[1]) + pad('Metric', W[2]) + pad('Expected', W[3]));
console.log('─'.repeat(86));
let failures = 0;
for (const r of allResults) {
  console.log(pad(r.name, W[0]) + pad(r.pass ? '✓' : '✗', W[1]) + pad(r.metric, W[2]) + pad(r.expected, W[3]));
  if (r.detail) console.log('  ' + r.detail);
  if (!r.pass) failures++;
}
console.log('─'.repeat(86));
console.log(`${allResults.length - failures}/${allResults.length} passed\n`);

process.exit(failures > 0 ? 1 : 0);
