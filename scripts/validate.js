#!/usr/bin/env node
/**
 * validate.js — QAS ground-truth test suite (T1–T8)
 * Usage: npm run validate
 * Exits 0 if all tests pass, 1 if any fail.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const SIM_ARGS = ['run', '--manifest-path', 'wasm-kernel/Cargo.toml', '--features', 'cli', '--bin', 'qas_sim', '--release', '--'];
const WATER = 'scenes/water_cluster.json';
const KNALL = 'scenes/knallgas.json';

// Regenerate canonical scenes from catalog before running tests.
// This ensures CLI and browser use identical geometry, zero initial velocities,
// and the same el_table/pair_table/ktheta.
import { execSync } from 'node:child_process';
try {
  execSync('node scripts/gen_scene.js water_cluster knallgas', { stdio: 'inherit' });
} catch (e) {
  console.error('gen_scene.js failed:', e.message);
  process.exit(1);
}

// ── helpers ──────────────────────────────────────────────────────────────────

function run(sceneAndArgs) {
  const args = [...SIM_ARGS, ...sceneAndArgs.trim().split(/\s+/)];
  const r = spawnSync('cargo', args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  return { stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
/** Parse TSV/CSV stdout into array of row objects keyed by header. */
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

/** Parse bond-type counts from stderr summary line "bond types   = OH:N OO:N HH:N" */
function parseBondTypes(stderr) {
  const m = stderr.match(/bond types\s*=\s*OH:(\d+)\s+OO:(\d+)\s+HH:(\d+)/);
  return m ? { oh: +m[1], oo: +m[2], hh: +m[3] } : null;
}

// ── scene override: inject bath_temp by patching JSON on the fly ──────────────
// We write a temp file rather than adding a CLI flag (V0 scope: no kernel changes).
import { writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function withTemp(scenePath, patch) {
  const base = JSON.parse(readFileSync(scenePath, 'utf8'));
  Object.assign(base, patch);
  const tmp = join(tmpdir(), `qas_validate_${Date.now()}.json`);
  writeFileSync(tmp, JSON.stringify(base));
  return tmp;
}

// ── test definitions ─────────────────────────────────────────────────────────

const results = [];

function test(name, fn) {
  try {
    const { pass, metric, expected, detail } = fn();
    results.push({ name, pass, metric, expected, detail: detail ?? '' });
  } catch (e) {
    results.push({ name, pass: false, metric: 'ERROR', expected: '-', detail: e.message });
  }
}

// T1 — Water stability 298K, 600 frames
test('T1 water-stable-298K', () => {
  const { stdout } = run(`${WATER} 600`);
  const rows = parseTSV(stdout);
  if (!rows.length) return { pass: false, metric: 'no output', expected: 'bonds=30, ke<2' };
  const last = rows.at(-1);
  const bonds = +last.bonds;
  const ke_ratio = +last.ke_ratio;
  const anyBreak = rows.some(r => r.bond_log && r.bond_log !== '-' && r.bond_log.includes('BROKEN'));
  const pass = bonds === 30 && ke_ratio < 2.0 && !anyBreak;
  return { pass, metric: `bonds=${bonds} ke=${ke_ratio.toFixed(2)} break=${anyBreak}`, expected: 'bonds=30 ke<2 break=false' };
});

// T2 — Water stability 600K, 300 frames
test('T2 water-stable-600K', () => {
  const tmp = withTemp(WATER, { bath_temp: 600 });
  try {
    const { stdout } = run(`${tmp} 300`);
    const rows = parseTSV(stdout);
    if (!rows.length) return { pass: false, metric: 'no output', expected: 'bonds>=25 ke<4' };
    const last = rows.at(-1);
    const bonds = +last.bonds;
    const ke_ratio = +last.ke_ratio;
    const pass = bonds >= 25 && ke_ratio < 4.0;
    return { pass, metric: `bonds=${bonds} ke=${ke_ratio.toFixed(2)}`, expected: 'bonds>=25 ke<4' };
  } finally { try { unlinkSync(tmp); } catch {} }
});

// T3 — Water dissociation onset sweep 500–3500K
test('T3 water-dissoc-onset', () => {
  const temps = [500, 1000, 1500, 2000, 2500, 3000, 3500];
  let firstBreakK = null;
  for (const t of temps) {
    const tmp = withTemp(WATER, { bath_temp: t });
    try {
      const { stdout } = run(`${tmp} 300`);
      const rows = parseTSV(stdout);
      const broke = rows.some(r => r.bond_log && r.bond_log !== '-' && r.bond_log.includes('BROKEN'));
      if (broke && firstBreakK === null) firstBreakK = t;
    } finally { try { unlinkSync(tmp); } catch {} }
  }
  const pass = firstBreakK !== null && firstBreakK >= 2000 && firstBreakK <= 3500;
  return { pass, metric: `first_break=${firstBreakK ?? 'none'}K`, expected: '2000–3500K' };
});

// T4 — Knallgas pre-spark stability (30 frames, no spark)
test('T4 knallgas-prespark', () => {
  const { stdout } = run(`${KNALL} 30`);
  const rows = parseTSV(stdout);
  if (!rows.length) return { pass: false, metric: 'no output', expected: 'bonds=12 ke<3' };
  const first = rows[0];
  const last = rows.at(-1);
  const bonds = +last.bonds;
  const ke_ratio_f1 = +first.ke_ratio;
  const anyBreak = rows.some(r => r.bond_log && r.bond_log !== '-' && r.bond_log.includes('BROKEN'));
  const pass = bonds === 12 && ke_ratio_f1 < 3.0 && !anyBreak;
  return { pass, metric: `bonds=${bonds} ke_f1=${ke_ratio_f1.toFixed(2)} break=${anyBreak}`, expected: 'bonds=12 ke_f1<3 break=false' };
});

// T5 — Knallgas reaction (spark at scene ignition_frame, 3000 frames)
test('T5 knallgas-reaction', () => {
  const { stdout, stderr } = run(`${KNALL} 3000 --spark --reaction`);
  const rows = parseTSV(stdout);
  const bt = parseBondTypes(stderr);
  if (!bt) {
    return { pass: false, metric: `no bond-type summary`, expected: 'oh>=4 oo=0' };
  }
  const pass = bt.oh >= 4 && bt.oo === 0;
  return { pass, metric: `oh=${bt.oh} oo=${bt.oo} hh=${bt.hh}`, expected: 'oh>=4 oo=0' };
});

// T6 — Ar inertness (water_cluster + 4 Ar atoms)
// Criterion: no Ar-X bonds form (FORMED events only involve water atom slots 0-44).
test('T6 ar-inertness', () => {
  const base = JSON.parse(readFileSync(WATER, 'utf8'));
  const AR_EL = 10;
  const waterCount = base.atoms.length; // 45
  // Place Ar at domain corners, well outside water cluster x=124-1676, y=200-959
  const arAtoms = [
    { x: 50,              y: 50,               z: 0, vx: 0, vy: 0, vz: 0, mass: 39.948, charge: 0, el_idx: AR_EL, symbol: 'Ar' },
    { x: base.width_pm-50, y: 50,              z: 0, vx: 0, vy: 0, vz: 0, mass: 39.948, charge: 0, el_idx: AR_EL, symbol: 'Ar' },
    { x: 50,              y: base.height_pm-50, z: 0, vx: 0, vy: 0, vz: 0, mass: 39.948, charge: 0, el_idx: AR_EL, symbol: 'Ar' },
    { x: base.width_pm-50, y: base.height_pm-50, z: 0, vx: 0, vy: 0, vz: 0, mass: 39.948, charge: 0, el_idx: AR_EL, symbol: 'Ar' },
  ];
  const patched = { ...base, atoms: [...base.atoms, ...arAtoms] };
  const tmp = join(tmpdir(), `qas_validate_ar_${Date.now()}.json`);
  writeFileSync(tmp, JSON.stringify(patched));
  try {
    const { stdout, stderr } = run(`${tmp} 300`);
    const rows = parseTSV(stdout);
    if (!rows.length) return { pass: false, metric: 'no output', expected: 'no Ar bonds' };
    // Check FORMED events: any slot >= waterCount is an Ar atom
    const arBondFormed = rows.some(r =>
      r.bond_log && r.bond_log !== '-' && r.bond_log.split(';').some(ev => {
        const m = ev.match(/FORMED\((\d+),(\d+)\)/);
        return m && (+m[1] >= waterCount || +m[2] >= waterCount);
      })
    );
    const last = rows.at(-1);
    const ke_ratio = +last.ke_ratio;
    const pass = !arBondFormed && ke_ratio < 8.0;
    return { pass, metric: `ar_bond=${arBondFormed} ke=${ke_ratio.toFixed(2)}x`, expected: 'no Ar bonds, ke<8' };
  } finally { try { unlinkSync(tmp); } catch {} }
});

// T7 — H-O-H angle fidelity (298K, 300 frames)
// We measure angle from positions: for each H-O-H triplet, compute angle.
// Since we don't have --angle-stats yet, we use --atoms stderr output.
test('T7 water-angle', () => {
  const { stdout, stderr } = run(`${WATER} 300 --atoms`);
  const rows = parseTSV(stdout);
  if (!rows.length) return { pass: false, metric: 'no output', expected: '100–109°' };

  // Parse atom positions from stderr lines: "A\tframe\tslot\tsym\tx\ty\t..."
  // Collect last-frame positions
  const lastFrame = +rows.at(-1).frame;
  const atomLines = stderr.split('\n').filter(l => l.startsWith('A\t'));
  const lastAtoms = {};
  for (const l of atomLines) {
    const p = l.split('\t');
    if (+p[1] === lastFrame) lastAtoms[+p[2]] = { sym: p[3], x: +p[4], y: +p[5] };
  }

  // Find O atoms and their bonded H atoms from scene bonds
  const base = JSON.parse(readFileSync(WATER, 'utf8'));
  const angles = [];
  for (const ang of (base.angles ?? [])) {
    const c = lastAtoms[ang.center], j = lastAtoms[ang.j], k = lastAtoms[ang.k];
    if (!c || !j || !k) continue;
    const jx = j.x - c.x, jy = j.y - c.y;
    const kx = k.x - c.x, ky = k.y - c.y;
    const rj = Math.hypot(jx, jy), rk = Math.hypot(kx, ky);
    if (rj < 1 || rk < 1) continue;
    const cos = (jx*kx + jy*ky) / (rj * rk);
    angles.push(Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI);
  }

  if (!angles.length) return { pass: false, metric: 'no angles found', expected: '100–109°' };
  const mean = angles.reduce((a, b) => a + b, 0) / angles.length;
  const sigma = Math.sqrt(angles.reduce((s, a) => s + (a - mean) ** 2, 0) / angles.length);
  const pass = mean >= 100 && mean <= 109 && sigma < 15;
  return { pass, metric: `mean=${mean.toFixed(1)}° σ=${sigma.toFixed(1)}°`, expected: '100–109° σ<15°' };
});

// T8 — KE equipartition (298K, 300 frames, water_cluster)
// Check per-species KE/target within 0.7–1.5×.
// We use --atoms to get per-atom velocities at last frame.
test('T8 ke-equipartition', () => {
  const { stdout, stderr } = run(`${WATER} 300 --atoms`);
  const rows = parseTSV(stdout);
  if (!rows.length) return { pass: false, metric: 'no output', expected: 'H,O within 0.7–1.5×' };

  const lastFrame = +rows.at(-1).frame;
  const atomLines = stderr.split('\n').filter(l => l.startsWith('A\t'));
  const lastAtoms = atomLines.filter(l => +l.split('\t')[1] === lastFrame)
    .map(l => { const p = l.split('\t'); return { sym: p[3], vx: +p[6], vy: +p[7] }; });

  // mass lookup
  const mass = { H: 1.008, O: 15.999 };
  const ke = { H: 0, O: 0 }, count = { H: 0, O: 0 };
  for (const a of lastAtoms) {
    if (!(a.sym in mass)) continue;
    ke[a.sym] += 0.5 * mass[a.sym] * (a.vx ** 2 + a.vy ** 2);
    count[a.sym]++;
  }

  const R = 0.0083144626;
  const T = 298;
  // 2D KE target per atom = R*T (2 translational DOF)
  const target = { H: R * T * count.H, O: R * T * count.O };
  const ratioH = count.H ? ke.H / target.H : 1;
  const ratioO = count.O ? ke.O / target.O : 1;
  const pass = ratioH >= 0.7 && ratioH <= 1.5 && ratioO >= 0.7 && ratioO <= 1.5;
  return {
    pass,
    metric: `H=${ratioH.toFixed(2)}× O=${ratioO.toFixed(2)}×`,
    expected: '0.7–1.5× each',
  };
});

// ── print results ─────────────────────────────────────────────────────────────

const W = [22, 6, 32, 24, 0];
const pad = (s, n) => String(s).padEnd(n);

console.log('\n' + pad('Test', W[0]) + pad('Pass', W[1]) + pad('Metric', W[2]) + pad('Expected', W[3]));
console.log('─'.repeat(86));
let failures = 0;
for (const r of results) {
  const icon = r.pass ? '✓' : '✗';
  console.log(pad(r.name, W[0]) + pad(icon, W[1]) + pad(r.metric, W[2]) + pad(r.expected, W[3]));
  if (r.detail) console.log('  ' + r.detail);
  if (!r.pass) failures++;
}
console.log('─'.repeat(86));
console.log(`${results.length - failures}/${results.length} passed\n`);

process.exit(failures > 0 ? 1 : 0);
