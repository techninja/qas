/**
 * Subatomic Phase B Target_Tests (subatomic-expansion task 3.15; design
 * Component 13, Property 12's band). Not Gate_Tests: they are reported and
 * never change the exit code, and they carry no realism-expansion phase.
 *
 * `sub.halflife` (Req 22.1): five radionuclides, each in a decay scene under
 * a Decay_Clock that shows its Nuclide_Table half-life as `FIT_SHOWN`
 * frames, run `FIT_FRAMES` frames at its own block of seeds and pooled to
 * over 2000 atoms. ³H (tritium_decay), ²²Na and ²¹⁰Po (decay_chain; the
 * ²¹⁰Po made by its ²¹⁰Bi), ¹²⁸I (neutron_activation, each ¹²⁷I + n at frame
 * 0, capture off) and the short-lived ²¹¹Po (decay_chain, each ²¹⁰Bi + p at
 * frame 0; a Full_Tier-only row). Each fitted half-life must lie in the 3σ
 * binomial band of the table's (`subBFit.js`); the main branch is reported.
 *
 * `sub.i128` (Req 33.6): the neutron_activation scene as the page runs it
 * (its clock, Cross_Section_Scale and neutron beam), `I128_FRAMES` frames at
 * each of the 96 seeds from its catalog seed. Its ¹²⁷I become ¹²⁸I by
 * capture, about 13 of 16 per seed; the apparent half-life, multiplied by
 * the scene's Decay_Clock, must lie in the 3σ band of 24.99 min, and the β⁻
 * share of the decays in the 3σ band of the Detailed_Tier's 93.1 %.
 *
 * Both fail on an event a log lost, an EC on an atom with no electron, an
 * atom the accounting cannot explain, or too few atoms (`subBJudge.js`).
 * Run them alone: `node scripts/validate.js sub.halflife sub.i128`.
 * @module scripts/validate/tests/subB
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { clockFor, tableEntry } from './subBFit.js';
import { combine, judge } from './subBJudge.js';
import { runSeeds } from './subBRuns.js';

/** Frames per `sub.halflife` run, and the half-life in frames its clocks show. */
export const [FIT_FRAMES, FIT_SHOWN] = [200, 50];
/** Frames per `sub.i128` run (2 min at 1×, 24 shown half-lives). */
export const I128_FRAMES = 7200;

const nuc = (/** @type {number} */ z, /** @type {number} */ n) => ({ z, n });
/**
 * `sub.halflife` cases: the nuclide, its scene and its seeds `[first,
 * count]`; `host` and `op` the frame-0 op that makes it, `xsScale` the
 * `--cross-section-scale`.
 */
export const FIT_CASES = Object.freeze([
  { name: 'H-3', target: nuc(1, 2), scene: 'tritium_decay', seeds: [31100, 42] },
  { name: 'Na-22', target: nuc(11, 11), scene: 'decay_chain', seeds: [31200, 84] },
  { name: 'Po-210', target: nuc(84, 126), scene: 'decay_chain', seeds: [31300, 126] },
  { name: 'I-128', target: nuc(53, 75), scene: 'neutron_activation', seeds: [31400, 126] },
  { name: 'Po-211', target: nuc(84, 127), scene: 'decay_chain', seeds: [31500, 126] },
]);
/** The frame-0 ops and scales of the `FIT_CASES` that need them, by name. */
const FIT_OPS = Object.freeze({
  'I-128': { host: nuc(53, 74), op: '+n', xsScale: 0 },
  'Po-211': { host: nuc(83, 127), op: '+p' },
});
/** `sub.i128`: the scene's own settings, from its catalog seed 325. */
export const I128_CASE = Object.freeze({
  name: 'I-128',
  target: nuc(53, 75),
  scene: 'neutron_activation',
  seeds: [325, 96],
  frames: I128_FRAMES,
});

/**
 * The `runSeeds` case of fit case `c`: its op, `FIT_FRAMES` and the clock
 * that shows its table half-life as `FIT_SHOWN` frames.
 * @param {any} c
 */
export function fitCase(c) {
  const t = tableEntry(c.target.z, c.target.n);
  const scale = t ? clockFor(t.halfLifeS, FIT_SHOWN) : NaN;
  return { ...c, ...FIT_OPS[/** @type {keyof FIT_OPS} */ (c.name)], frames: FIT_FRAMES, scale };
}

/** `sub.halflife`: every fit case, one after the other. @param {typeof runSeeds} [runs] */
export async function runHalfLifeFit(runs = runSeeds) {
  const t0 = performance.now();
  const parts = [];
  for (const c of FIT_CASES.map(fitCase)) parts.push(judge(c, await runs(c), c.scale));
  return combine(parts, t0);
}

/** `sub.i128`: at the clock its runs report; the β⁻ share must pass too. @param {typeof runSeeds} [runs] */
export async function runI128(runs = runSeeds) {
  const t0 = performance.now();
  const r = await runs(I128_CASE);
  const part = judge(I128_CASE, r, r.scales[0]);
  return combine([{ ...part, pass: part.pass && part.br?.pass === true }], t0);
}

/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([
  {
    id: 'sub.halflife',
    kind: 'target',
    name: 'decay half-lives vs the Nuclide_Table (3σ binomial)',
    run: () => runHalfLifeFit(),
  },
  {
    id: 'sub.i128',
    kind: 'target',
    name: 'neutron_activation ¹²⁸I half-life and β⁻ share (3σ binomial)',
    run: () => runI128(),
  },
]);
/** Register this file's tests in `reg`, with no phase. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS);
register();
