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
 *
 * - knallgas-ignition: `knallgas` with its own spark armed (frame 10), 10 s.
 * - water-liquid-ambience: `water_liquid` warming to its 298 K bath, 8 s.
 * - force-hand-bond-break: `mol_hcl`; the Force_Hand grabs the H at 2.5 s,
 *   drags it off the Cl and lets go (`audioClipsHand.js`), 8 s.
 * - periodic-table-tour: the Element_Notes of H … Ar, one each, 0.4 s apart,
 *   with no simulation (`audioClipsTour.js`), 6.65 s.
 *
 * The Snapshots are recorded in node (`audioClipsScenes.js`, one kernel
 * frame per 1/60 s, 1× speed), then sounded in headless Chromium on an
 * OfflineAudioContext (`audioClipsPage.js`, `audioClipsRender.js`) at the
 * default Mixer_Channel levels, panned and attenuated in the scene's fitted
 * 2D view, as with audio already on when the scene loads (no Soft_Start
 * fade; `--soft-start` keeps the fade-in, for a check). The recorder
 * (`audioClipsTaps.js`) renders each Mixer_Channel's share beside the output.
 * `--calm` also renders each scene clip with the Calm_Preset turned on
 * through the Audio_Mixer (`<name>-calm.wav`). Writes 16-bit stereo
 * `<name>.wav` and `clips.json` (levels, per-channel levels, counts,
 * per-second timeline) to `--out` and prints a summary per clip against the
 * checkpoint 18 baseline (`audioClipsBaseline.js`; copied there from the
 * default `--out` before its first overwrite) with what measures oddly
 * (`audioClipsMix.js`); exits 1 when a clip failed or the page logged an error.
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

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = arg('out', CLIP_DIR);
const pick = arg('clips', CLIPS.map((c) => c.name).join(',')).split(',');
const rate = Number(arg('rate', 48000));
const soft = process.argv.includes('--soft-start');
const baseDir = arg('baseline', BASELINE);
const variants = process.argv.includes('--calm') ? [false, true] : [false];
const say = (s) => process.stderr.write(`[audio-clips] ${s}\n`);

const unknown = pick.filter((p) => !CLIPS.some((c) => c.name === p));
if (unknown.length) {
  console.error(`unknown clip(s): ${unknown.join(', ')}; known: ${CLIPS.map((c) => c.name)}`);
  process.exit(2);
}
if (resolve(out) === resolve(CLIP_DIR)) {
  const kept = keepBaseline(out, baseDir);
  if (kept.length) say(`kept the checkpoint 18 baseline: ${kept.length} files -> ${baseDir}`);
}
const base = loadBaseline(baseDir);
mkdirSync(out, { recursive: true });
/** @type {Map<string, any>} */
const recs = new Map();
for (const clip of CLIPS.filter((c) => pick.includes(c.name))) {
  say(`recording ${clip.name}: ${clip.scene ?? 'no scene'}, ${clip.seconds} s at ${FPS} frames/s`);
  recs.set(clip.name, clip.tour ? tourRecord(clip) : recordClip(clip));
}

const softStart = soft ? 'the Soft_Start fade-in' : 'none (audio already on; cue held on load)';
const run = { at: new Date().toISOString(), rate, fps: FPS, softStart, clips: [], problems: [] };
const browser = await chromium.launch();
try {
  const { page, problems } = await openClipPage(browser, recs);
  run.browser = `Chromium ${browser.version()}`;
  for (const rec of recs.values()) {
    for (const calm of rec.clip.tour ? [false] : variants) {
      const file = join(out, `${rec.clip.name}${calm ? '-calm' : ''}.wav`);
      say(`rendering ${file}`);
      const r = rec.clip.tour
        ? await renderTour(page, rec, { rate, soft })
        : await renderClip(page, rec, { rate, fps: FPS, calm, soft });
      if (r.missing) {
        run.problems.push(`${file}: skipped, ${r.missing}`);
        continue;
      }
      writeFileSync(file, encodeWav(r.channels, r.rate));
      const c = summarize(file, rec, r, FPS);
      run.clips.push(Object.assign(c, { versus: versus(c, base), oddities: oddities(c) }));
      run.problems.push(...r.errors.map((e) => `${file}: ${e}`));
    }
  }
  run.problems.push(...new Set(problems));
} catch (e) {
  run.problems.push(`render failed: ${e?.stack ?? e}`);
} finally {
  await browser.close();
}

writeFileSync(join(out, 'clips.json'), `${JSON.stringify(run, null, 2)}\n`);
for (const c of run.clips) console.log(`${formatSummary(c)}\n`);
console.log(join(out, 'clips.json'));
if (run.problems.length)
  console.error(`\nproblems (${run.problems.length}):\n  ${run.problems.join('\n  ')}`);
const failed = run.problems.some((p) => !p.includes('skipped'));
process.exit(failed || run.clips.length === 0 ? 1 : 0);
