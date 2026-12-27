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
import { join } from 'node:path';
import { KERNEL_DIR, runSim } from '../lib/cli.js';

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
export async function listFlag(flag) {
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
      if (c.preset !== 'baseline')
        throw new Error(`allowed_changes (${e.preset}) names non-baseline cell ${id}`);
      out.add(id);
    }
  return out;
}
/** A cell of a preset or scene that the manifest does not list yet. */
export const isNewCell = (manifest, c) =>
  !manifest.presets.includes(c.preset) || !manifest.scenes.includes(c.scene);

if (import.meta.url === `file://${process.argv[1]}`) {
  import('./capture-start-run.js')
    .then(({ main }) => main())
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
