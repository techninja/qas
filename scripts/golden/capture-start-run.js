/** Capture-start command implementation split from capture-start.js. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildCli } from '../lib/cli.js';
import { runMatrix } from '../sweep/run.js';
import { buildManifest } from './capture-start-manifest.js';
import { checkManifest } from './capture-start-check.js';
import {
  LOAD_REJECTION,
  MANIFEST_PATH,
  SEEDS,
  START_DIR,
  captureSpec,
  listFlag,
  manifestCell,
} from './capture-start.js';

/** Parse --shard I/N from argv; returns { index, total } or undefined. */
function parseShard(argv) {
  const si = argv.indexOf('--shard');
  if (si < 0) return undefined;
  const v = argv[si + 1];
  const m = /^(\d+)\/(\d+)$/.exec(v);
  if (!m) throw new Error(`--shard must be I/N, got ${v}`);
  const index = Number(m[1]);
  const total = Number(m[2]);
  if (index < 1 || index > total) throw new Error(`--shard must satisfy 1 <= I <= N, got ${v}`);
  return { index, total };
}

export async function main() {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  const addNew = argv.includes('--add-new');
  const ti = argv.indexOf('--threads');
  const threads = ti >= 0 ? Number(argv[ti + 1]) : undefined;
  const shard = parseShard(argv);
  await buildCli();
  const [allScenes, presets] = await Promise.all([
    listFlag('--list-scenes'),
    listFlag('--list-configs'),
  ]);
  const scenes = shard
    ? allScenes.filter((_, pos) => pos % shard.total === shard.index - 1)
    : allScenes;
  if (shard)
    console.error(
      `start hashes: shard ${shard.index}/${shard.total}: ${scenes.length} of ${allScenes.length} scenes`,
    );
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
  if (check) {
    checkManifest({ cells, rejected, scenes, presets, shard, addNew, secs });
    return;
  }
  const manifest = buildManifest({ n, rejected, cells, scenes, presets });
  mkdirSync(START_DIR, { recursive: true });
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `wrote ${cells.length} cells and ${rejected.length} load rejections to wasm-kernel/tests/golden/start/manifest.json (${secs} s)`,
  );
}
