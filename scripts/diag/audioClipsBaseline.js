/**
 * The checkpoint 18 baseline of the audio feedback clips (`audioClips.js`,
 * canvas-first-ui task 26.7): before the first re-render overwrites the
 * default clip folder, its WAVs and `clips.json` are copied to BASELINE
 * (once: an existing BASELINE is never touched), and each new clip's peak
 * and RMS are printed against the baseline clip of the same file name.
 * At checkpoint 18 the limiter (threshold −12 dB, 20:1) raised every signal
 * under its threshold by its automatic makeup gain (6.84 dB); since task
 * 26.6 the makeup trim cancels the makeup gain and the fixed output gain
 * (OUTPUT_DB) sits before the limiter, so at the same fader positions a
 * signal under the threshold is BUS_DB louder than at checkpoint 18 before
 * any tone or mix change.
 * @module scripts/diag/audioClipsBaseline
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { OUTPUT_DB, makeupDb } from '#utils/audioBus.js';

/** The default clip folder, and the baseline's. */
export const CLIP_DIR = '.check/audio-clips';
export const BASELINE = '.check/audio-clips-cp18';
/** The level change (dB) the bus stages alone make against checkpoint 18. */
export const BUS_DB = Math.round((OUTPUT_DB - makeupDb({ threshold: -12, ratio: 20 })) * 100) / 100;

/**
 * Copy `out`'s WAVs and `clips.json` to `dir`, unless `dir` exists or `out`
 * has no `clips.json`. @param {string} out @param {string} dir
 * @returns {string[]} the copied file names
 */
export function keepBaseline(out, dir) {
  if (existsSync(dir) || !existsSync(join(out, 'clips.json'))) return [];
  mkdirSync(dir, { recursive: true });
  const files = readdirSync(out).filter((f) => f.endsWith('.wav') || f === 'clips.json');
  for (const f of files) copyFileSync(join(out, f), join(dir, f));
  return files;
}

/**
 * The baseline clips by file name (`knallgas-ignition.wav` → its summary),
 * empty when `dir` has no readable `clips.json`. @param {string} dir
 * @returns {Map<string, any>}
 */
export function loadBaseline(dir) {
  try {
    const run = JSON.parse(readFileSync(join(dir, 'clips.json'), 'utf8'));
    return new Map(
      run.clips.map((/** @type {any} */ c) => [basename(c.file), { ...c, at: run.at }]),
    );
  } catch {
    return new Map();
  }
}

/**
 * Clip summary `c` against its baseline in `base`: each level then and now
 * (dBFS) and the change (dB); null without a baseline clip.
 * @param {{ file: string, peakDb: number, rmsDb: number }} c
 * @param {Map<string, any>} base
 */
export function versus(c, base) {
  const b = base.get(basename(c.file));
  if (!b) return null;
  const pair = (/** @type {'peakDb' | 'rmsDb'} */ k) => ({
    then: b[k],
    now: c[k],
    change: Math.round((c[k] - b[k]) * 10) / 10,
  });
  return { at: b.at, peakDb: pair('peakDb'), rmsDb: pair('rmsDb') };
}

const sign = (/** @type {number} */ x) => (x > 0 ? `+${x}` : `${x}`);

/** One console line for `versus` result `v`. @param {ReturnType<typeof versus>} v */
export function formatVersus(v) {
  if (!v) return '  vs checkpoint 18: no baseline clip';
  const one = (/** @type {string} */ k, /** @type {any} */ p) =>
    `${k} ${p.then} -> ${p.now} dBFS (${sign(p.change)} dB)`;
  return (
    `  vs checkpoint 18: ${one('peak', v.peakDb)}, ${one('RMS', v.rmsDb)}` +
    ` (the bus stages alone: ${sign(BUS_DB)} dB)`
  );
}
