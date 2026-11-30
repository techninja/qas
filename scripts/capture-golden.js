#!/usr/bin/env node
/**
 * capture-golden.js — record golden `qas_sim` outputs (Req 19.13, 22.25).
 *
 * Writes wasm-kernel/tests/golden/<id>.{stdout.tsv,final_atoms.tsv,stderr.txt}
 * and wasm-kernel/tests/golden/manifest.json. Each manifest entry holds the
 * exact argv; `wasm-kernel/tests/determinism.rs` replays every entry from
 * `wasm-kernel/` and compares bytes.
 *
 * Entries:
 *   - single runs of the grid_fill scenes × seeds × frame counts (≤ 300),
 *     plus `--spark` runs for the grid_fill scenes that have an ignition;
 *   - single runs of the explicit-geometry scenes × frame counts (no seed:
 *     explicit geometry ignores it);
 *   - Legacy_Sweeps at 200 frames: `--sweep` on legacy_water.json and
 *     `--sweep-spark`, `--sweep-morse`, `--sweep-photon` on legacy_knallgas.json.
 *
 * Single runs pass `--atoms --reaction`. Recorded outputs:
 *   stdout       the whole stdout (frame rows, or sweep rows);
 *   final_atoms  the `A\t` stderr lines of the last frame, i.e. the `A` lines
 *                whose second field equals the second field of the last `A` line;
 *   stderr       every stderr line that does not start with `A\t`.
 * Every run is replayed with `--config legacy-40a8639` (frozen parameters).
 * Re-recorded 2026-11-22 after exp/powf/ln moved to `libm::` for native/wasm
 * bit parity; the output no longer equals commit 40a8639 byte for byte.
 * Sweep entries record stdout and stderr only. No output contains wall-clock
 * timing, so the files are byte-reproducible.
 *
 * Usage:
 *   node scripts/capture-golden.js            build qas_sim, write golden files
 *   node scripts/capture-golden.js --check    build, rerun, compare; exit 1 on any difference
 *   add --no-build to use the existing wasm-kernel/target/release/qas_sim
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, childEnv, resolveBin } from './toolchain/probe.js';
import { entries, splitStderr } from './golden/entries.js';

const KERNEL_DIR = join(ROOT, 'wasm-kernel');
const GOLDEN_DIR = join(KERNEL_DIR, 'tests', 'golden');
const BIN = 'target/release/qas_sim';
const GOLDEN_CONFIG = 'legacy-40a8639';

function build() {
  const cargo = resolveBin('cargo') ?? 'cargo';
  const r = spawnSync(cargo, ['build', '--release', '--features', 'cli', '--bin', 'qas_sim'], {
    cwd: KERNEL_DIR,
    env: childEnv(),
    stdio: 'inherit',
  });
  if (r.status !== 0) {
    console.error('cargo build failed');
    process.exit(1);
  }
}

/** Run one entry; return `{ file suffix → content }`. */
function capture(entry) {
  // Same extra argv as tests/determinism.rs (GOLDEN_CONFIG); not stored in the manifest.
  const r = spawnSync(join(KERNEL_DIR, BIN), [...entry.argv, '--config', GOLDEN_CONFIG], {
    cwd: KERNEL_DIR,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) {
    throw new Error(`${entry.id}: qas_sim exited ${r.status}\n${r.stderr}`);
  }
  const files = { 'stdout.tsv': r.stdout };
  const { finalAtoms, rest } = splitStderr(r.stderr);
  if (entry.kind === 'single') {
    if (finalAtoms === null) throw new Error(`${entry.id}: no A lines on stderr`);
    files['final_atoms.tsv'] = finalAtoms;
  }
  files['stderr.txt'] = rest;
  return files;
}

function main() {
  const flags = new Set(process.argv.slice(2));
  const check = flags.has('--check');
  if (!flags.has('--no-build')) build();
  if (!existsSync(join(KERNEL_DIR, BIN))) {
    console.error(`missing ${BIN}; build it or drop --no-build`);
    process.exit(1);
  }

  const list = entries();
  const manifest = {
    version: 1,
    description:
      'Golden qas_sim outputs. Run `target/release/qas_sim <argv>` from wasm-kernel/ and compare bytes. ' +
      'stdout = full stdout; final_atoms = stderr lines starting with "A\\t" whose second tab field equals ' +
      'that of the last such line; stderr = all stderr lines not starting with "A\\t", joined with "\\n".',
    cwd: 'wasm-kernel',
    binary: BIN,
    entries: [],
  };
  const outputs = new Map();
  for (const entry of list) {
    const files = capture(entry);
    const rec = { id: entry.id, kind: entry.kind, argv: entry.argv, files: {} };
    for (const [suffix, content] of Object.entries(files)) {
      const name = `${entry.id}.${suffix}`;
      rec.files[suffix.split('.')[0]] = name;
      outputs.set(name, content);
    }
    manifest.entries.push(rec);
  }
  outputs.set('manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);

  if (check) {
    const diffs = [];
    for (const [name, content] of outputs) {
      const path = join(GOLDEN_DIR, name);
      if (!existsSync(path)) diffs.push(`missing ${name}`);
      else if (readFileSync(path, 'utf8') !== content) diffs.push(`differs ${name}`);
    }
    if (diffs.length) {
      console.error(diffs.join('\n'));
      console.error(`golden check: ${diffs.length} file(s) differ`);
      process.exit(1);
    }
    console.log(`golden check: ${outputs.size} files identical (${list.length} entries)`);
    return;
  }

  mkdirSync(GOLDEN_DIR, { recursive: true });
  // Files only: subdirectories (e.g. `start/`, the start-of-feature manifest) are kept.
  for (const f of readdirSync(GOLDEN_DIR, { withFileTypes: true }))
    if (f.isFile()) rmSync(join(GOLDEN_DIR, f.name));
  let bytes = 0;
  for (const [name, content] of outputs) {
    writeFileSync(join(GOLDEN_DIR, name), content);
    bytes += Buffer.byteLength(content);
  }
  console.log(
    `wrote ${outputs.size} files (${list.length} entries, ${(bytes / 1024).toFixed(0)} KiB) to wasm-kernel/tests/golden/`,
  );
}

main();
