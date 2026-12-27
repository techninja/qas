#!/usr/bin/env node
/**
 * Audio feedback clips (canvas-first-ui tasks 17.6, 26.7, Req 23, 33.27,
 * 33.28; design §12 "Feedback loop", §26): short WAV clips of the
 * Audio_Engine sounding recorded Snapshot sequences, for the maintainer to
 * listen to and steer the tuning, the same review pattern as the
 * Orbital_Gallery. A diagnostic, not an assertion test. It never starts or
 * stops the dev server, and needs none.
 *
 *   node scripts/diag/audioClips.js [--out=.check/audio-clips] [--calm]
 *     [--clips=knallgas-ignition,water-liquid-ambience,force-hand-bond-break,periodic-table-tour]
 *     [--soft-start] [--baseline=.check/audio-clips-cp18] [--rate=48000]
 *   node scripts/diag/audioClips.js [--calm] [--out=.check/audio-clips-radiation]
 *     --clips=radiation-kinds,radiation-rates,decay-motifs,transmutations,superheavy-chain
 *
 * - knallgas-ignition: `knallgas` with its own spark armed (frame 10), 10 s.
 * - water-liquid-ambience: `water_liquid` warming to its 298 K bath, 8 s.
 * - force-hand-bond-break: `mol_hcl`; the Force_Hand grabs the H at 2.5 s,
 *   drags it off the Cl and lets go (`audioClipsHand.js`), 8 s.
 * - periodic-table-tour: the Element_Notes of H … Ar, one each, 0.4 s apart,
 *   with no simulation (`audioClipsTour.js`), 6.65 s.
 * - The radiation review clips (subatomic-expansion task 13.16, Req 40;
 *   `audioClipsRadiation.js`, rendered by `audioClipsRadiationRender.js`):
 *   the particle kinds' energy ladders, the source rates, the Decay_Motifs,
 *   the transmutations, and the superheavy_chain scene with its
 *   Radiation_Deliveries. Rendered only when named; their default `--out` is
 *   `.check/audio-clips-radiation/`, with no baseline, and `--soft-start`
 *   does not apply to them.
 *
 * The Snapshots are recorded in node (`audioClipsScenes.js`, one kernel
 * frame per 1/60 s, 1× speed), then sounded in headless Chromium on an
 * OfflineAudioContext (`audioClipsPage.js`, `audioClipsRender.js`) at the
 * default Mixer_Channel levels, panned and attenuated in the scene's fitted
 * 2D view, as with audio already on when the scene loads (no Soft_Start
 * fade; `--soft-start` keeps the fade-in, for a check). The recorder
 * (`audioClipsTaps.js`) renders each Mixer_Channel's share beside the output.
 * `--calm` also renders each clip but the tour with the Calm_Preset turned
 * on through the Audio_Mixer (`<name>-calm.wav`). Writes 16-bit stereo
 * `<name>.wav` and `clips.json` (levels, per-channel levels, counts,
 * per-second timeline) to each clip's folder and prints a summary per clip
 * against the checkpoint 18 baseline (`audioClipsBaseline.js`; copied there
 * from the default `--out` before its first overwrite) with what measures
 * oddly (`audioClipsMix.js`); exits 1 when a clip failed or the page logged an error.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { CLIPS, FPS, recordClip } from './audioClipsScenes.js';
import { openClipPage } from './audioClipsPage.js';
import { renderClip } from './audioClipsRender.js';
import { renderTour, tourRecord } from './audioClipsTour.js';
import { formatSummary, summarize } from './audioClipsReport.js';
import { oddities } from './audioClipsMix.js';
import { BASELINE, CLIP_DIR, keepBaseline, loadBaseline, versus } from './audioClipsBaseline.js';
import { encodeWav } from './audioClipsWav.js';
import { RAD_CLIPS, RAD_CLIP_DIR, radiationRecord } from './audioClipsRadiation.js';
import { renderRadiation } from './audioClipsRadiationRender.js';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const given = arg('out', null);
const pick = arg('clips', CLIPS.map((c) => c.name).join(',')).split(',');
const rate = Number(arg('rate', 48000));
const soft = process.argv.includes('--soft-start');
const baseDir = arg('baseline', BASELINE);
const variants = process.argv.includes('--calm') ? [false, true] : [false];
const say = (s) => process.stderr.write(`[audio-clips] ${s}\n`);
const ALL = [...CLIPS, ...RAD_CLIPS];

const unknown = pick.filter((p) => !ALL.some((c) => c.name === p));
if (unknown.length) {
  console.error(`unknown clip(s): ${unknown.join(', ')}; known: ${ALL.map((c) => c.name)}`);
  process.exit(2);
}
/** Each picked clip's folder: `--out`, else its kind's default. */
const dirOf = (clip) => given ?? (clip.radiation ? RAD_CLIP_DIR : CLIP_DIR);
const picked = ALL.filter((c) => pick.includes(c.name));
const dirs = [...new Set(picked.map(dirOf))];
for (const out of dirs) {
  if (resolve(out) !== resolve(CLIP_DIR)) continue;
  const kept = keepBaseline(out, baseDir);
  if (kept.length) say(`kept the checkpoint 18 baseline: ${kept.length} files -> ${baseDir}`);
}
const base = loadBaseline(baseDir);
/** @type {Map<string, any>} */
const recs = new Map();
for (const clip of picked) {
  const what = clip.scene ? `${clip.scene}, ${clip.seconds} s at ${FPS} frames/s` : 'no scene';
  say(`recording ${clip.name}: ${what}`);
  const record = clip.tour ? tourRecord : clip.scene ? recordClip : radiationRecord;
  recs.set(clip.name, record(clip));
}
/** The render of `rec`, with the Calm_Preset when `calm`. */
const render = (page, rec, calm) => {
  const { clip } = rec;
  if (clip.radiation) return renderRadiation(page, rec, { rate, calm });
  if (clip.tour) return renderTour(page, rec, { rate, soft });
  return renderClip(page, rec, { rate, fps: FPS, calm, soft });
};

const softStart = soft ? 'the Soft_Start fade-in' : 'none (audio already on; cue held on load)';
const at = new Date().toISOString();
const runs = new Map(dirs.map((d) => [d, { at, rate, fps: FPS, softStart, clips: [], problems: [] }])); // prettier-ignore
const problems = [];
const browser = await chromium.launch();
try {
  const opened = await openClipPage(browser, recs);
  for (const run of runs.values()) run.browser = `Chromium ${browser.version()}`;
  for (const rec of recs.values()) {
    const [out, run] = [dirOf(rec.clip), runs.get(dirOf(rec.clip))];
    mkdirSync(out, { recursive: true });
    for (const calm of rec.clip.tour ? [false] : variants) {
      const file = join(out, `${rec.clip.name}${calm ? '-calm' : ''}.wav`);
      say(`rendering ${file}`);
      const r = await render(opened.page, rec, calm);
      if (r.missing) {
        run.problems.push(`${file}: skipped, ${r.missing}`);
        continue;
      }
      writeFileSync(file, encodeWav(r.channels, r.rate));
      const c = summarize(file, rec, r, FPS);
      if (!rec.clip.radiation) c.versus = versus(c, base);
      run.clips.push(Object.assign(c, { oddities: oddities(c) }));
      run.problems.push(...r.errors.map((e) => `${file}: ${e}`));
    }
  }
  problems.push(...new Set(opened.problems));
} catch (e) {
  problems.push(`render failed: ${e?.stack ?? e}`);
} finally {
  await browser.close();
}

let failed = false;
for (const [out, run] of runs) {
  run.problems.push(...problems);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'clips.json'), `${JSON.stringify(run, null, 2)}\n`);
  for (const c of run.clips) console.log(`${formatSummary(c)}\n`);
  console.log(join(out, 'clips.json'));
  if (run.problems.length)
    console.error(`\nproblems (${run.problems.length}):\n  ${run.problems.join('\n  ')}`);
  failed ||= run.problems.some((p) => !p.includes('skipped')) || run.clips.length === 0;
}
process.exit(failed ? 1 : 0);
