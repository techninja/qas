/**
 * The radiation columns of the audio clips report (`audioClipsReport.js`,
 * subatomic-expansion task 13.16; Req 40.6; design Component 21): per
 * radiation clip, the Radiation_Channel's share of the summed channel
 * energy (`audioClipsMix.js` shares), what the Radiation_Voices did (births
 * read, single voices, Bell_Pairs, Radiation_Textures and the births they
 * absorbed, dropped, stolen and muted candidates, the most at once) and what
 * the transmutation sounds did (gestures, glides with their Lifts and
 * Settles, Isotope_Grace_Notes, IT strikes, motifs alone and with a glide,
 * strums and the gestures they took, the most at once), and the clip's
 * timeline marks, so a sound can be matched to its cause. The peak and RMS
 * are the summary's own.
 * @module scripts/diag/audioClipsRadiationReport
 */
import { shares } from './audioClipsMix.js';

/**
 * The radiation columns of render `r` (`renderRadiation`) of record `rec`.
 * @param {any} rec @param {any} r
 */
export function radiationColumns(rec, r) {
  const [v, x] = [r.radiation.voice, r.radiation.trans];
  const share = r.mix ? shares(r.mix).radiation : NaN;
  return {
    sharePct: Math.round(share * 10) / 10,
    voice: {
      ...{ births: v.births, voices: v.voices, bells: v.bells, textures: v.textures },
      ...{
        absorbed: v.absorbed,
        dropped: v.dropped,
        stolen: v.stolen,
        muted: v.muted,
        most: v.most,
      },
    },
    transmute: {
      ...{ gestures: x.gestures, glides: x.glides, lifts: x.lifts, settles: x.settles },
      ...{ graces: x.graces, strikes: x.strikes, motifs: x.motifs, withMotif: x.withMotif },
      ...{ strums: x.strums, strummed: x.strummed, stolen: x.stolen, muted: x.muted, most: x.most },
    },
    marks: rec.marks ?? null,
  };
}

/** The console lines of summary `c`'s radiation columns (`c.radiation`). @param {any} c */
export function radiationLines(c) {
  const R = c.radiation;
  if (!R) return [];
  const [v, x] = [R.voice, R.transmute];
  const lines = [
    `  radiation: ${v.births} births -> ${v.voices} voices, ${v.bells} Bell_Pairs, ` +
      `${v.textures} textures (${v.absorbed} births absorbed); ${v.dropped} dropped, ` +
      `${v.stolen} stolen, ${v.muted} muted; at most ${v.most} at once; ` +
      `Radiation_Channel share ${R.sharePct} %`,
    `  transmutation: ${x.gestures} gestures: ${x.glides} glides (${x.lifts} Lifts, ` +
      `${x.settles} Settles), ${x.graces} grace notes, ${x.strikes} IT strikes, ` +
      `${x.motifs} motifs alone, ${x.withMotif} with a motif; ${x.strums} strums of ` +
      `${x.strummed}; ${x.stolen} stolen, ${x.muted} muted; at most ${x.most} at once`,
  ];
  const marks = R.marks ?? [];
  for (let i = 0; i < marks.length; i += 4)
    lines.push(
      `  ${i ? '         ' : 'timeline:'} ${marks
        .slice(i, i + 4)
        .map((/** @type {any} */ m) => `${m.at} s ${m.what}`)
        .join('; ')}`,
    );
  return lines;
}
