/**
 * The radiation review clips (subatomic-expansion task 13.16; Req 40.1–40.5;
 * design Component 21): the clip list, and the synthetic Radiation_Deliveries
 * and Snapshots of the four clips that need no kernel run. Pure and seeded,
 * so two builds are equal and two renders give the same bytes.
 *
 * - radiation-kinds: each kind at five energies across its band, RAD_STEP s
 *   apart and KIND_GAP s between kinds (α, e⁻, e⁺, γ, n, p), then H-alpha,
 *   sodium D and Lyman-alpha emission-line photons, then a positron and,
 *   RAD_STEP s later, its Bell_Pair (two m_e c² photons with consecutive ids
 *   at one point).
 * - radiation-rates: for each kind, Poisson births at 1, 20, 100, 400 and
 *   2000 per s, RATE_SECONDS each, KIND_GAP s between kinds, with the
 *   energies of the kind's source (`radiationSources.js`: the ²⁴¹Am α, the
 *   ⁹⁰Sr β⁻ and ²²Na β⁺ shapes, the ¹³⁷Cs γ; a 4 MeV Am-Be-like neutron and a
 *   2 MeV proton). One delivery per 1/60 s frame, empty ones too, as a
 *   running scene posts one while its particles fly.
 * - decay-motifs, transmutations: `audioClipsRadiationDecays.js`.
 * - superheavy-chain: the superheavy_chain scene for 20 s at 1×, recorded
 *   with its Radiation_Deliveries by `audioClipsScenes.js`.
 *
 * The schedule is `radiationSchedule.js`'s: emission 0 at the segment's
 * start, then exponential gaps (`gapFrames`, drawn by `u01(seed, n,
 * K_GAP)`), each segment its own `sourceSeed`; emission n's energy is drawn
 * by `u01(seed, n, 2)`, as `emission` draws a β energy.
 * @module scripts/diag/audioClipsRadiation
 */
import { PARTICLE_KINDS } from '#sim/simProtocolLayout.js';
import { RATE_FRAMES, u01 } from '#sim/radiationSources.js';
import { gapFrames, sceneKey, sourceSeed } from '#sim/radiationSchedule.js';
import { HC_KEV_NM, ME_C2_KEV } from '#utils/audioRadiationMap.js';
import { motifSteps, transmuteSteps } from './audioClipsRadiationDecays.js';
import {
  EMISSION_LINES,
  KIND_GAP,
  KIND_ORDER,
  LADDERS,
  LEAD,
  RAD_STEP,
  RATES,
  RATE_SECONDS,
  SOURCE_KEV,
} from './audioClipsRadiationData.js';
export * from './audioClipsRadiationData.js';

/** Where the births are (pm); with no drawn view every voice plays centred. */
const AT = [1000, 600, 0];

const code = (/** @type {string} */ kind) => PARTICLE_KINDS.indexOf(kind);
const frameOf = (/** @type {number} */ at) => 1 + Math.round(at * RATE_FRAMES);
const ms = (/** @type {number} */ t) => Math.round(t * 1000) / 1000;

/**
 * The emission times (s) in [t0, t1) of a Poisson source of `rate` per s
 * keyed by `seed`: emission 0 at t0, then `gapFrames` apart.
 * @param {number} seed @param {number} rate @param {number} t0 @param {number} t1
 */
export function poissonTimes(seed, rate, t0, t1) {
  const out = [];
  for (let [n, t] = [1, t0]; t < t1; n++) {
    out.push(t);
    t += gapFrames({ seed }, n, rate) / RATE_FRAMES;
  }
  return out;
}

/** radiation-kinds: one delivery per birth. */
function kindsSteps() {
  const [steps, marks] = [/** @type {any[]} */ ([]), /** @type {any[]} */ ([])];
  let [id, at] = [1, LEAD];
  const birth = (/** @type {number[][]} */ births) => steps.push({ at, frame: frameOf(at), births }); // prettier-ignore
  for (const kind of KIND_ORDER) {
    marks.push({ at: ms(at), what: `${kind} ${LADDERS[kind].join(', ')} keV` });
    for (const keV of LADDERS[kind]) {
      birth([[id++, code(kind), keV, ...AT]]);
      at += RAD_STEP;
    }
    at += KIND_GAP - RAD_STEP;
  }
  marks.push({ at: ms(at), what: EMISSION_LINES.map((l) => `${l.name} ${l.nm} nm`).join(', ') });
  for (const line of EMISSION_LINES) {
    birth([[id++, code('photon'), HC_KEV_NM / line.nm, ...AT]]);
    at += RAD_STEP;
  }
  const keV = SOURCE_KEV.positron(0.5);
  marks.push({ at: ms(at), what: `positron ${keV.toFixed(1)} keV, then its Bell_Pair` });
  birth([[id++, code('positron'), keV, ...AT]]);
  at += RAD_STEP;
  birth([0, 1].map((k) => [id + k, code('photon'), ME_C2_KEV, ...AT]));
  return { steps, marks, seconds: at + 2 * RAD_STEP };
}

/** radiation-rates: every frame's births, one delivery per frame. */
function ratesSteps() {
  /** @type {Map<number, number[][]>} */
  const frames = new Map();
  const [marks, scene] = [/** @type {any[]} */ ([]), sceneKey('radiation-rates')];
  let [id, t, n] = [1, LEAD, 0];
  for (const kind of KIND_ORDER) {
    for (const rate of RATES) {
      const seed = sourceSeed(++n, scene);
      const times = poissonTimes(seed, rate, t, t + RATE_SECONDS);
      marks.push({ at: ms(t), what: `${kind} ${rate}/s (${times.length})` });
      times.forEach((at, k) => {
        const f = Math.floor(at * RATE_FRAMES);
        if (!frames.has(f)) frames.set(f, []);
        frames.get(f)?.push([id++, code(kind), SOURCE_KEV[kind](u01(seed, k, 2)), ...AT]);
      });
      t += RATE_SECONDS;
    }
    t += KIND_GAP;
  }
  const end = Math.ceil((t - KIND_GAP) * RATE_FRAMES);
  const steps = Array.from({ length: end }, (_, f) => ({ at: f / RATE_FRAMES, frame: f + 1, births: frames.get(f) ?? [] })); // prettier-ignore
  return { steps, marks, seconds: end / RATE_FRAMES + 1 };
}

const BUILD = { 'radiation-kinds': kindsSteps, 'radiation-rates': ratesSteps, 'decay-motifs': motifSteps, transmutations: transmuteSteps }; // prettier-ignore

/**
 * The record of synthetic clip `clip` (a `RAD_CLIPS` entry without a
 * scene), shaped for the report (`summarize`): its steps, marks and length.
 * @param {{ name: string }} clip
 */
export function radiationRecord(clip) {
  const build = BUILD[/** @type {keyof typeof BUILD} */ (clip.name)];
  if (!build) throw new Error(`no synthetic radiation clip ${clip.name}`);
  return { clip, ...build(), view: null, hand: null, formed: 0, broken: 0 };
}
