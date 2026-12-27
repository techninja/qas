/**
 * The per-clip summary of the audio feedback clips (`audioClips.js`,
 * canvas-first-ui tasks 17.6, 26.7): what the maintainer will hear (length,
 * peak and RMS dBFS against the checkpoint 18 baseline, the loudest half
 * second, when sound starts, samples over the Master_Bus ceiling, and each
 * Mixer_Channel's levels, `audioClipsMix.js`) next to what happened (bond
 * events, collisions, the notes, clicks and strums they became, voices,
 * reaction cues, the temperature and its coupling level, the Force_Hand's
 * grab, break and release times, and the tour's notes), so a sound can be
 * matched to its cause, and what measures oddly. A radiation clip (task
 * 13.16) adds the radiation columns (`audioClipsRadiationReport.js`).
 * @module scripts/diag/audioClipsReport
 */
import { CEILING } from '#utils/audioBus.js';
import { countOver, levels, rmsTimeline } from './audioClipsWav.js';
import { SILENT_DB, mixLines } from './audioClipsMix.js';
import { formatVersus } from './audioClipsBaseline.js';
import { radiationColumns, radiationLines } from './audioClipsRadiationReport.js';

export { SILENT_DB } from './audioClipsMix.js';
const WIN = 0.5;

const sum = (secs, k) => secs.reduce((n, s) => n + (s?.[k] ?? 0), 0);
const range = (secs, k) => {
  const v = secs.filter(Boolean).map((s) => s[k]);
  return v.length ? [Math.min(...v), Math.max(...v)] : [NaN, NaN];
};
const db = (x) => (Number.isFinite(x) ? `${x.toFixed(1)} dBFS` : 'silent');
const at = (frame, fps) => (Number.isInteger(frame) ? Math.round((frame / fps) * 100) / 100 : null);
const KEYS = ['formed', 'broken', 'hits', 'notes', 'clicks', 'strums', 'played', 'muted'];

/**
 * The summary record of one rendered clip (written to clips.json).
 * @param {string} file @param {any} rec  `recordClip` or `tourRecord`
 * @param {any} r  `renderClip` or `renderTour` @param {number} fps
 */
export function summarize(file, rec, r, fps) {
  const L = levels(r.channels);
  const rms = rmsTimeline(r.channels, r.rate, WIN);
  const loud = rms.indexOf(Math.max(...rms));
  const onset = rms.findIndex((x) => x > SILENT_DB);
  const { secs } = r;
  const counts = Object.fromEntries(KEYS.map((k) => [k, sum(secs, k)]));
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
    softStart: !!r.softStart,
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
    tour: r.tour ?? null,
    radiation: r.radiation ? radiationColumns(rec, r) : null,
    mix: r.mix ?? null,
    limiter: r.limiter ?? null,
    rmsTimeline: { windowS: WIN, dbfs: rms },
    perSecond: secs,
  };
}

/** The tour's notes, four to a line. @param {any[]} notes */
function tourLines(notes) {
  const one = (n) => `${n.el} ${n.note} ${n.freq.toFixed(1)} Hz ${n.timbre} @${n.at} s`;
  const out = [];
  for (let i = 0; i < notes.length; i += 4)
    out.push(
      `  ${i ? '      ' : 'tour: '}${notes
        .slice(i, i + 4)
        .map(one)
        .join('; ')}`,
    );
  return out;
}

/**
 * The console lines for summary `c`, with its `versus` (the checkpoint 18
 * baseline) and `oddities` when set.
 */
export function formatSummary(c) {
  const n = c.counts;
  const cues = c.cuesS.length ? c.cuesS.map((t) => `${t} s`).join(', ') : 'none';
  const lines = [
    `${c.file}  ${c.seconds} s  peak ${db(c.peakDb)}  RMS ${db(c.rmsDb)}  ` +
      `loudest 0.5 s ${db(c.loudest.rmsDb)} at ${c.loudest.atS} s  ` +
      `first sound ${c.onsetS ?? '-'} s  over ceiling ${c.overCeiling}  [${c.preset}]`,
  ];
  if (c.versus !== undefined) lines.push(formatVersus(c.versus));
  if (c.tour) lines.push(...tourLines(c.tour));
  else if (c.radiation && !c.scene) lines.push(...radiationLines(c));
  else
    lines.push(
      `  ${n.formed} formed, ${n.broken} broken, ${n.hits} collisions -> ${n.notes} notes, ` +
        `${n.clicks} clicks, ${n.strums} strums; ${n.played} voices played ` +
        `(max ${n.maxVoices} at once), ${n.muted} muted; reaction cues: ${cues}`,
      ...radiationLines(c),
    );
  const T = c.temperatureK?.length ? `; T ${c.temperatureK.join('-')} K` : '';
  const k = c.couplingLevel?.length ? `, coupling level ${c.couplingLevel.join('-')}` : '';
  let tail = `  L/R RMS ${c.channelRmsDb.join('/')} dBFS${T}${k}`;
  const h = c.hand;
  if (h)
    tail +=
      `; ${h.tool}: grab atom ${h.grabbed} at ${h.grabS} s, bond broke at ${h.breakS ?? '-'} s, ` +
      `release at ${h.releaseS} s (pulled ${h.pulledPm} pm)`;
  lines.push(tail, ...mixLines(c));
  const odd = c.oddities ?? [];
  lines.push(odd.length ? `  odd: ${odd.join('; ')}` : '  odd: nothing');
  return lines.join('\n');
}
