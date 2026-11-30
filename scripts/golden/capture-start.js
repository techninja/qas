#!/usr/bin/env node
/**
 * capture-start.js — record the start-of-feature hashes (realism-expansion
 * task 1.4, Req 3.1, 3.2).
 *
 * Runs one Matrix_Sweep over every Scene_Catalog scene × every
 * KernelConfig_Preset in `PRESETS` × seeds {catalog, +1} × FRAMES frames with
 * the `state_hash` and `molecules` outputs, `--no-timing`, and
 * `detail: ["output"]`, then writes `wasm-kernel/tests/golden/start/manifest.json`
 * with, per cell, the final state hash and the SHA-256 of the cell's stdout.
 * The scene and preset lists come from `qas_sim --list-scenes` and
 * `qas_sim --list-configs`, so the manifest covers exactly what exists now.
 *
 * Each cell equals the single run
 *   qas_sim <scene> <frames> --config <preset> [--seed <seed>] --state-hash --no-timing --molecules
 * run from `wasm-kernel/` (`argv` in the manifest; Req 22.16). Timing fields
 * are never recorded. `allowed_changes` starts empty; a fold under the
 * Fold_Rule appends `{ preset, fidelity_report, cells }` naming `baseline` cells.
 *
 * Usage:
 *   node scripts/golden/capture-start.js            write the manifest
 *   node scripts/golden/capture-start.js --check    rerun and compare; exit 1 on any difference
 *     (a `baseline` cell listed in `allowed_changes` may differ)
 *   node scripts/golden/capture-start.js --check --add-new
 *                                                   same, then append the cells of presets/scenes
 *                                                   the manifest does not list yet
 *   add --threads N to bound the Rayon pool
 * @module scripts/golden/capture-start
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KERNEL_DIR, buildCli, runSim } from '../lib/cli.js';
import { runMatrix } from '../sweep/run.js';

export const START_DIR = join(KERNEL_DIR, 'tests', 'golden', 'start');
export const MANIFEST_PATH = join(START_DIR, 'manifest.json');
export const FRAMES = 300;
/** Seed axis: the catalog layout seed (`+0`) and the next one (`+1`). */
export const SEEDS = ['+0', '+1'];
export const OUTPUTS = ['state_hash', 'molecules'];

/**
 * Cell errors that are scene-load rejections required by the design error
 * table, not failures: an Ewald preset (`coul-ewald`) on a box that needs more
 * than its kmax (`water_vapor`). They are listed under `rejected` in the
 * manifest instead of `cells`, and `--check` compares that list too.
 */
export const LOAD_REJECTION = /Ewald kmax buffer too small/;
/** SHA-256 hex of a string (UTF-8). */
export const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

/** Parse the JSON array printed by `qas_sim --list-scenes` / `--list-configs`. */
async function listFlag(flag) {
  const r = await runSim([flag]);
  if (r.code !== 0) throw new Error(`qas_sim ${flag} exited ${r.code}\n${r.stderr}`);
  return JSON.parse(r.stdout);
}

/** The Matrix_Spec of the capture. */
export function captureSpec(scenes, presets) {
  return {
    name: 'start-hashes',
    blocks: [
      {
        id: 'start',
        axes: { scene: scenes, preset: presets, seed: SEEDS, frames: [FRAMES] },
        output: OUTPUTS,
        detail: ['output'],
      },
    ],
  };
}

/** Equivalent single-run argv (relative to `wasm-kernel/`) of a row. */
export function cellArgv(row) {
  return [
    row.scene,
    String(row.frames),
    '--config',
    row.preset,
    ...(row.seed === null || row.seed === undefined ? [] : ['--seed', String(row.seed)]),
    '--state-hash',
    '--no-timing',
    '--molecules',
  ];
}

/** Manifest cell of one Matrix_Row (no timing fields). */
export function manifestCell(row, seedLabel) {
  if (row.status === 'error') throw new Error(`cell ${row.cell} failed: ${row.error}`);
  // `detail: ["output"]` puts `{stdout, stderr}` on the JSONL row as `output`.
  const stdout = row.output?.stdout;
  if (typeof stdout !== 'string') throw new Error(`cell ${row.cell}: no captured stdout`);
  if (!row.state_hash) throw new Error(`cell ${row.cell}: no state_hash`);
  return {
    id: `${row.scene}__${row.preset}__seed${seedLabel}__f${row.frames}`,
    scene: row.scene,
    preset: row.preset,
    seed_axis: seedLabel,
    seed: row.seed ?? null,
    frames: row.frames,
    argv: cellArgv(row),
    state_hash: row.state_hash,
    stdout_sha256: sha256(stdout),
  };
}

/**
 * Ids of the `baseline` cells a fold allows to differ (`allowed_changes`
 * entries `{ preset, fidelity_report, reason, cells }`), as in
 * `tests/start_hashes.rs`: a listed id that is unknown or not a `baseline`
 * cell is an error.
 */
export function allowedIds(manifest) {
  const byId = new Map(manifest.cells.map((c) => [c.id, c]));
  const out = new Set();
  for (const e of manifest.allowed_changes ?? [])
    for (const id of e.cells ?? []) {
      const c = byId.get(id);
      if (!c) throw new Error(`allowed_changes (${e.preset}) names unknown cell ${id}`);
      if (c.preset !== 'baseline') throw new Error(`allowed_changes (${e.preset}) names non-baseline cell ${id}`);
      out.add(id);
    }
  return out;
}
/** A cell of a preset or scene that the manifest does not list yet. */
export const isNewCell = (manifest, c) => !manifest.presets.includes(c.preset) || !manifest.scenes.includes(c.scene);

async function main() {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  // With --check: append the cells of presets/scenes missing from the
  // manifest instead of failing on them (existing cells are compared first).
  const addNew = argv.includes('--add-new');
  const ti = argv.indexOf('--threads');
  const threads = ti >= 0 ? Number(argv[ti + 1]) : undefined;
  await buildCli();
  const [scenes, presets] = await Promise.all([listFlag('--list-scenes'), listFlag('--list-configs')]);
  const spec = captureSpec(scenes, presets);
  const n = scenes.length * presets.length * SEEDS.length;
  console.error(`start hashes: ${scenes.length} scenes × ${presets.length} presets × ${SEEDS.length} seeds = ${n} cells`);
  const t0 = Date.now();
  const r = await runMatrix(spec, { maxCells: n, threads, noTiming: true });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const isRejected = (row) => row.status === 'error' && LOAD_REJECTION.test(row.error ?? '');
  const nRejected = r.rows.filter(isRejected).length;
  // The matrix exits 1 when any row has status `error`; allowed only when
  // every such row is a design load rejection.
  const errors = r.rows.filter((row) => row.status === 'error').length;
  if (r.rows.length !== n || (r.code !== 0 && !(r.code === 1 && errors === nRejected && errors > 0))) {
    console.error(r.stderr);
    throw new Error(`matrix exited ${r.code} with ${r.rows.length}/${n} rows`);
  }
  // Rows are in Cell_Coordinates order: [block, scene, preset, seed, …].
  const rejected = r.rows.filter(isRejected).map((row) => ({
    id: `${row.scene}__${row.preset}__seed${SEEDS[row.coords[3]]}__f${row.frames}`,
    scene: row.scene,
    preset: row.preset,
    seed_axis: SEEDS[row.coords[3]],
    error: row.error,
  }));
  const cells = r.rows.filter((row) => !isRejected(row)).map((row) => manifestCell(row, SEEDS[row.coords[3]]));
  const ids = new Set(cells.map((c) => c.id));
  if (ids.size !== cells.length) throw new Error('duplicate cell ids');
  const manifest = {
    version: 1,
    description:
      'Start-of-feature hashes (realism-expansion Req 3.2). Each cell is `target/release/qas_sim <argv>` run ' +
      'from wasm-kernel/; state_hash is the final HASH line (FNV-1a, hex) and stdout_sha256 the SHA-256 of the ' +
      'whole stdout. No timing fields. Only `baseline` cells listed in an allowed_changes entry may differ.',
    cwd: 'wasm-kernel',
    binary: 'target/release/qas_sim',
    frames: FRAMES,
    seeds: SEEDS,
    outputs: OUTPUTS,
    scenes,
    presets,
    notes: [`Captured with one ${n}-cell Matrix_Sweep at ${FRAMES} frames for every scene (no frame cuts).`],
    allowed_changes: [],
    rejected,
    cells,
  };
  if (check) {
    if (!existsSync(MANIFEST_PATH)) throw new Error(`missing ${MANIFEST_PATH}`);
    const old = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
    const byId = new Map(old.cells.map((c) => [c.id, c]));
    const allowed = allowedIds(old);
    const diffs = [];
    const added = [];
    let nAllowed = 0;
    for (const c of cells) {
      const o = byId.get(c.id);
      if (!o) {
        if (addNew && isNewCell(old, c)) added.push(c);
        else diffs.push(`new ${c.id}`);
      } else if (o.state_hash !== c.state_hash || o.stdout_sha256 !== c.stdout_sha256) {
        if (allowed.has(c.id)) nAllowed++;
        else diffs.push(`differs ${c.id}`);
      }
      byId.delete(c.id);
    }
    for (const id of byId.keys()) diffs.push(`missing ${id}`);
    const oldRej = new Map((old.rejected ?? []).map((c) => [c.id, c]));
    const addedRej = [];
    for (const c of rejected) {
      const o = oldRej.get(c.id);
      if (!o) {
        if (addNew && isNewCell(old, c)) addedRej.push(c);
        else diffs.push(`newly rejected ${c.id}`);
      } else if (o.error !== c.error) diffs.push(`rejection differs ${c.id}`);
      oldRej.delete(c.id);
    }
    for (const id of oldRej.keys()) diffs.push(`no longer rejected ${id}`);
    if (diffs.length) {
      console.error(diffs.join('\n'));
      console.error(`start hashes: ${diffs.length} cell(s) differ (${secs} s)`);
      process.exit(1);
    }
    const kept = cells.length - added.length - nAllowed;
    console.log(
      `start hashes: ${kept} cells identical, ${nAllowed} baseline cells differ as allowed by allowed_changes, ` +
        `${rejected.length - addedRej.length} load rejections unchanged (${secs} s)`,
    );
    if (addNew && (added.length || addedRej.length)) {
      const newPresets = presets.filter((p) => !old.presets.includes(p));
      const newScenes = scenes.filter((s) => !old.scenes.includes(s));
      const merged = {
        ...old,
        scenes: [...old.scenes, ...newScenes],
        presets: [...old.presets, ...newPresets],
        notes: [
          ...old.notes,
          `Added by --check --add-new: ${added.length} cells and ${addedRej.length} load rejection(s) for new ` +
            `presets [${newPresets.join(', ')}] and scenes [${newScenes.join(', ')}]; every existing cell was compared first.`,
        ],
        rejected: [...(old.rejected ?? []), ...addedRej],
        cells: [...old.cells, ...added],
      };
      writeFileSync(MANIFEST_PATH, `${JSON.stringify(merged, null, 2)}\n`);
      console.log(`added ${added.length} cells and ${addedRej.length} load rejections to the manifest`);
    }
    return;
  }
  mkdirSync(START_DIR, { recursive: true });
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `wrote ${cells.length} cells and ${rejected.length} load rejections to wasm-kernel/tests/golden/start/manifest.json (${secs} s)`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
