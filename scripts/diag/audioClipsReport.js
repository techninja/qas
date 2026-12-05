/**
 * The per-clip summary of the audio feedback clips (`audioClips.js`,
 * canvas-first-ui task 17.6): what the maintainer will hear (length, peak
 * and RMS dBFS, the loudest half second, when sound starts, samples over the
 * Master_Bus ceiling) next to what happened (bond events, collisions, the
 * notes, clicks and textures they became, voices, reaction cues, the
 * temperature and its coupling level, and the Force_Hand's grab, break and
 * release times), so a sound can be matched to its cause.
 * @module scripts/diag/audioClipsReport
 */
import { CEILING } from '#utils/audioBus.js';
import { countOver, levels, rmsTimeline } from './audioClipsWav.js';

/** RMS (dBFS) under which a half-second window counts as silent. */
export const SILENT_DB = -60;
const WIN = 0.5;

const sum = (secs, k) => secs.reduce((n, s) => n + (s?.[k] ?? 0), 0);
const range = (secs, k) => {
  const v = secs.filter(Boolean).map((s) => s[k]);
  return v.length ? [Math.min(...v), Math.max(...v)] : [NaN, NaN];
};
const db = (x) => (Number.isFinite(x) ? `${x.toFixed(1)} dBFS` : 'silent');
const at = (frame, fps) => (Number.isInteger(frame) ? Math.round((frame / fps) * 100) / 100 : null);

/**
 * The summary record of one rendered clip (written to clips.json).
 * @param {string} file @param {any} rec  `recordClip` @param {any} r  `renderClip` @param {number} fps
 */
export function summarize(file, rec, r, fps) {
  const L = levels(r.channels);
  const rms = rmsTimeline(r.channels, r.rate, WIN);
  const loud = rms.indexOf(Math.max(...rms));
  const onset = rms.findIndex((x) => x > SILENT_DB);
  const { secs } = r;
  const counts = Object.fromEntries(
    ['formed', 'broken', 'hits', 'notes', 'clicks', 'textures', 'played', 'muted'].map((k) => [
      k,
      sum(secs, k),
    ]),
  );
  const h = rec.hand;
  const hand = h && {
    ...h,
    grabS: at(h.grabFrame, fps),
    breakS: at(h.breakFrame, fps),
    releaseS: at(h.releaseFrame, fps),
  };
  return {
    file,
    scene: rec.clip.scene,
    preset: r.preset,
    levels: r.levels,
    seconds: Math.round((r.channels[0].length / r.rate) * 1000) / 1000,
    rate: r.rate,
    peakDb: Math.round(L.peakDb * 10) / 10,
    rmsDb: Math.round(L.rmsDb * 10) / 10,
    loudest: { atS: loud * WIN, rmsDb: rms[loud] },
    onsetS: onset < 0 ? null : onset * WIN,
    overCeiling: countOver(r.channels, CEILING),
    counts: { ...counts, cues: r.cues.length, maxVoices: range(secs, 'voices')[1] },
    cuesS: r.cues,
    channelRmsDb: r.channels.map((ch) => Math.round(levels([ch]).rmsDb * 10) / 10),
    temperatureK: r.span.T,
    couplingLevel: r.span.level,
    kernelCounters: { formed: rec.formed, broken: rec.broken },
    hand,
    rmsTimeline: { windowS: WIN, dbfs: rms },
    perSecond: secs,
  };
}

/** Three console lines for summary `c`. */
export function formatSummary(c) {
  const n = c.counts;
  const cues = c.cuesS.length ? c.cuesS.map((t) => `${t} s`).join(', ') : 'none';
  const lines = [
    `${c.file}  ${c.seconds} s  peak ${db(c.peakDb)}  RMS ${db(c.rmsDb)}  ` +
      `loudest 0.5 s ${db(c.loudest.rmsDb)} at ${c.loudest.atS} s  ` +
      `first sound ${c.onsetS ?? '-'} s  over ceiling ${c.overCeiling}  [${c.preset}]`,
    `  ${n.formed} formed, ${n.broken} broken, ${n.hits} collisions -> ${n.notes} notes, ` +
      `${n.clicks} clicks, ${n.textures} textures; ${n.played} voices played ` +
      `(max ${n.maxVoices} at once), ${n.muted} muted; reaction cues: ${cues}`,
    `  L/R RMS ${c.channelRmsDb.join('/')} dBFS; T ${c.temperatureK.join('-')} K, ` +
      `coupling level ${c.couplingLevel.join('-')}`,
  ];
  const h = c.hand;
  if (h)
    lines[2] +=
      `; ${h.tool}: grab atom ${h.grabbed} at ${h.grabS} s, bond broke at ${h.breakS ?? '-'} s, ` +
      `release at ${h.releaseS} s (pulled ${h.pulledPm} pm)`;
  return lines.join('\n');
}
