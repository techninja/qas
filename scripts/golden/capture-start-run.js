/** Capture-start command implementation split from capture-start.js. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { buildCli } from '../lib/cli.js';
import { runMatrix } from '../sweep/run.js';
import { buildManifest } from './capture-start-manifest.js';
import {
  LOAD_REJECTION,
  MANIFEST_PATH,
  SEEDS,
  START_DIR,
  allowedIds,
  captureSpec,
  isNewCell,
  listFlag,
  manifestCell,
} from './capture-start.js';

export async function main() {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  // With --check: append the cells of presets/scenes missing from the
  // manifest instead of failing on them (existing cells are compared first).
  const addNew = argv.includes('--add-new');
  const ti = argv.indexOf('--threads');
  const threads = ti >= 0 ? Number(argv[ti + 1]) : undefined;
  await buildCli();
  const [scenes, presets] = await Promise.all([
    listFlag('--list-scenes'),
    listFlag('--list-configs'),
  ]);
  const spec = captureSpec(scenes, presets);
  const n = scenes.length * presets.length * SEEDS.length;
  console.error(
    `start hashes: ${scenes.length} scenes × ${presets.length} presets × ${SEEDS.length} seeds = ${n} cells`,
  );
  const t0 = Date.now();
  const r = await runMatrix(spec, { maxCells: n, threads, noTiming: true });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const isRejected = (row) => row.status === 'error' && LOAD_REJECTION.test(row.error ?? '');
  const nRejected = r.rows.filter(isRejected).length;
  // The matrix exits 1 when any row has status `error`; allowed only when
  // every such row is a design load rejection.
  const errors = r.rows.filter((row) => row.status === 'error').length;
  if (
    r.rows.length !== n ||
    (r.code !== 0 && !(r.code === 1 && errors === nRejected && errors > 0))
  ) {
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
  const cells = r.rows
    .filter((row) => !isRejected(row))
    .map((row) => manifestCell(row, SEEDS[row.coords[3]]));
  const ids = new Set(cells.map((c) => c.id));
  if (ids.size !== cells.length) throw new Error('duplicate cell ids');
  const manifest = buildManifest({ n, rejected, cells, scenes, presets });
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
      console.log(
        `added ${added.length} cells and ${addedRej.length} load rejections to the manifest`,
      );
    }
    return;
  }
  mkdirSync(START_DIR, { recursive: true });
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `wrote ${cells.length} cells and ${rejected.length} load rejections to wasm-kernel/tests/golden/start/manifest.json (${secs} s)`,
  );
}
