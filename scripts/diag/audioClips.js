#!/usr/bin/env node
/**
 * Audio feedback clips (canvas-first-ui task 17.6, Req 23; design §12
 * "Feedback loop"): short WAV clips of the Audio_Engine sounding recorded
 * Snapshot sequences, for the maintainer to listen to and steer the tuning,
 * the same review pattern as the Orbital_Gallery. A diagnostic, not an
 * assertion test. It never starts or stops the dev server, and needs none.
 *
 *   node scripts/diag/audioClips.js [--out=.check/audio-clips]
 *     [--clips=knallgas-ignition,water-liquid-ambience,force-hand-bond-break]
 *     [--calm] [--rate=48000]
 *
 * - knallgas-ignition: `knallgas` with its own spark armed (frame 10), 10 s.
 * - water-liquid-ambience: `water_liquid` warming to its 298 K bath, 8 s.
 * - force-hand-bond-break: `mol_hcl`; the Force_Hand grabs the H at 2.5 s,
 *   drags it off the Cl and lets go (`audioClipsHand.js`), 8 s.
 *
 * The Snapshots are recorded in node (`audioClipsScenes.js`, one kernel
 * frame per 1/60 s, 1× speed), then sounded in headless Chromium on an
 * OfflineAudioContext (`audioClipsPage.js`, `audioClipsRender.js`) with the
 * default mixer levels, panned and attenuated in the scene's fitted 2D view.
 * `--calm` also renders each clip with the Calm_Preset turned on through
 * the Audio_Mixer (`audioMixer.js`, `<name>-calm.wav`); it is skipped while
 * there is no mixer. Writes 16-bit stereo `<name>.wav` and
 * `clips.json` (levels, counts, per-second timeline) to `--out` and prints a
 * summary per clip; exits 1 when a clip failed or the page logged an error.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { CLIPS, FPS, recordClip } from './audioClipsScenes.js';
import { openClipPage } from './audioClipsPage.js';
import { renderClip } from './audioClipsRender.js';
import { formatSummary, summarize } from './audioClipsReport.js';
import { encodeWav } from './audioClipsWav.js';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = arg('out', '.check/audio-clips');
const pick = arg('clips', CLIPS.map((c) => c.name).join(',')).split(',');
const rate = Number(arg('rate', 48000));
const variants = process.argv.includes('--calm') ? [false, true] : [false];
const say = (s) => process.stderr.write(`[audio-clips] ${s}\n`);

const unknown = pick.filter((p) => !CLIPS.some((c) => c.name === p));
if (unknown.length) {
  console.error(`unknown clip(s): ${unknown.join(', ')}; known: ${CLIPS.map((c) => c.name)}`);
  process.exit(2);
}
mkdirSync(out, { recursive: true });
/** @type {Map<string, ReturnType<typeof recordClip>>} */
const recs = new Map();
for (const clip of CLIPS.filter((c) => pick.includes(c.name))) {
  say(`recording ${clip.name}: ${clip.scene}, ${clip.seconds} s at ${FPS} frames/s`);
  recs.set(clip.name, recordClip(clip));
}

const run = { at: new Date().toISOString(), rate, fps: FPS, clips: [], problems: [] };
const browser = await chromium.launch();
try {
  const { page, problems } = await openClipPage(browser, recs);
  run.browser = `Chromium ${browser.version()}`;
  for (const rec of recs.values()) {
    for (const calm of variants) {
      const file = join(out, `${rec.clip.name}${calm ? '-calm' : ''}.wav`);
      say(`rendering ${file}`);
      const r = await renderClip(page, rec, { rate, fps: FPS, calm });
      if (r.missing) {
        run.problems.push(`${file}: skipped, ${r.missing}`);
        continue;
      }
      writeFileSync(file, encodeWav(r.channels, r.rate));
      run.clips.push(summarize(file, rec, r, FPS));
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
