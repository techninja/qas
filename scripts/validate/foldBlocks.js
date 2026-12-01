/**
 * Fold check Matrix_Blocks: Baseline_Test argv → Matrix_Block, scene spark
 * frames, and the fold Matrix_Spec (split from fold.js).
 * @module scripts/validate/foldBlocks
 */
import { block, buildSpec } from './matrixTests.js';
import { toTest } from './tests/experiments.js';
import { run as defaultRun } from './harness.js';

/** @typedef {typeof import('./tests/baseline.js').CASES} Cases */

/** Single-run output flags that map one-to-one onto Matrix_Block `output` items. */
const OUTPUT_FLAGS = new Set([
  'csv',
  'atoms',
  'bo',
  'reaction',
  'bonds',
  'molecules',
  'events',
  'trans',
  'obs',
  'state_hash',
]);
/** Single-run value flags that map onto a matrix axis. */
const AXIS_FLAGS = {
  '--bath': 'bath',
  '--gamma': 'gamma',
  '--morse': 'morse',
  '--photon': 'photon',
  '--seed': 'seed',
};
/**
 * Matrix_Block for one single-run argv.
 * @param {string} id
 * @param {string[]} argv - `[scene, frames, ...flags]`, no `--config`.
 * @param {{ presets: string[], sparkFrame?: (scene: string) => number }} opts
 *   `sparkFrame` gives the scene's default spark frame; required if argv has `--spark`.
 */
export function argvToBlock(id, argv, { presets, sparkFrame }) {
  const [scene, framesArg, ...flags] = argv;
  let frames = Number(framesArg);
  if (!scene || !Number.isInteger(frames) || frames <= 0)
    throw new Error(`${id}: bad argv ${JSON.stringify(argv)}`);
  /** @type {Record<string, unknown>} */
  const axes = { scene, preset: presets };
  const output = [];
  let spark = null;
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i];
    if (f === '--spark') spark ??= 'legacy';
    else if (f === '--spark-at') spark = Number(flags[++i]);
    else if (f in AXIS_FLAGS) axes[AXIS_FLAGS[f]] = Number(flags[++i]);
    else if (f.startsWith('--') && OUTPUT_FLAGS.has(f.slice(2).replace(/-/g, '_')))
      output.push(f.slice(2).replace(/-/g, '_'));
    else throw new Error(`${id}: flag ${f} has no matrix equivalent`);
  }
  if (spark === 'legacy') {
    if (!sparkFrame) throw new Error(`${id}: --spark needs the scene's spark frame`);
    const d = sparkFrame(scene);
    axes.spark = d;
    frames += d;
  } else if (spark !== null) axes.spark = spark;
  axes.frames = frames;
  return block(id, axes, { output, detail: ['output'] });
}
/** True for a case with no Matrix_Block (`direct: true`). @param {{ direct?: boolean }} c */
export const isDirect = (c) => c.direct === true;
/** Argvs of a case: one per run. @param {{ args: string[] | string[][] }} c */
export const argvsOf = (c) =>
  /** @type {string[][]} */ (Array.isArray(c.args[0]) ? c.args : [c.args]);
/**
 * Default spark frame of each scene in `scenes`, read from the
 * `[ignition] fired at frame N` line of a 1-frame `--spark` single run.
 * @param {string[]} scenes @param {typeof defaultRun} [run]
 * @returns {Promise<Record<string, number>>}
 */
export async function sparkFrames(scenes, run = defaultRun) {
  const out = {};
  for (const s of [...new Set(scenes)]) {
    const { stderr } = await run([s, '1', '--spark', '--no-timing']);
    const m = stderr.match(/\[ignition\] fired at frame (\d+)/);
    if (!m) throw new Error(`no ignition line for scene ${s}`);
    out[s] = +m[1];
  }
  return out;
}
/**
 * One Matrix_Spec for `cases` × `presets`.
 * @param {Cases} cases @param {string[]} presets
 * @param {Record<string, number>} frames - Spark frame per scene.
 */
export function foldSpec(cases, presets, frames, matrixCases = []) {
  const sparkFrame = (/** @type {string} */ s) => {
    if (!(s in frames)) throw new Error(`no spark frame for scene ${s}`);
    return frames[s];
  };
  const tests = cases
    .filter((c) => !isDirect(c))
    .map((c) => ({
      id: c.id,
      matrix: argvsOf(c).map((a, i) => argvToBlock(`r${i}`, a, { presets, sparkFrame })),
    }));
  for (const e of matrixCases) tests.push(toTest(e, { preset: presets }));
  return buildSpec(tests, { name: 'fold' });
}
