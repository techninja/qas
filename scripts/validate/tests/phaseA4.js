/**
 * Phase A Target_Test T66 (Req 39.10).
 *
 * T66 runs the `oh_h2`, `cl_h2`, and `o_h2` Path_Profiles under the
 * spin–orbit preset `so-quench` and compares each full barrier
 * (`barrier_kj`, spin–orbit term included) and reaction energy
 * (`reaction_kj`) with the HTBH38/08 REF2 entries `rxn.<r>.barrier_so` and
 * `rxn.<r>.reaction_energy_so` within Reference_Tolerance. All six checks
 * must pass. The non-relativistic values (`barrier_nr_kj`,
 * `reaction_nr_kj`) and the switching factor S at the barrier maximum of
 * every Spin_Orbit_Centre (`s_at_ts`) are reported without gating.
 *
 * Config choice: T66 always runs under `so-quench` (`T66_CONFIG`),
 * regardless of `--config`. Req 39.10 defines T66 on "the spin–orbit
 * KernelConfig_Preset", and a preset without the term has no REF2
 * counterpart, so following `ctx.config` would turn T66 into a REF1 check
 * that T27/T29 already make.
 * @module scripts/validate/tests/phaseA4
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { SimError, run as defaultRun, stderrDetail } from '../harness.js';
import { parsePathProfile } from '../parse.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { refEntry } from './baselineT3.js';
import { withConfig } from './baseline.js';
/** Phase of this file's tests (default for a def without `phase`). */
export const PHASE = 'A';
/** Preset T66 runs under, independent of `--config`. */
export const T66_CONFIG = 'so-quench';
/** Path_Profiles of T66, in report order. */
export const T66_REACTIONS = Object.freeze(['oh_h2', 'cl_h2', 'o_h2']);
/** REF2 entry ids of a reaction's barrier and reaction energy. @param {string} r */
export const t66Refs = (r) => ({
  barrier: `rxn.${r}.barrier_so`,
  reaction: `rxn.${r}.reaction_energy_so`,
});
const fmt = (/** @type {number | null | undefined} */ x) =>
  x === null || x === undefined ? 'n/a' : (+x.toPrecision(4)).toString();
/** `name:S,…` text of an S map. @param {Record<string, number> | null} s */
const fmtS = (s) =>
  s && Object.keys(s).length
    ? Object.entries(s)
        .map(([k, v]) => `${k}:${fmt(v)}`)
        .join(',')
    : 'n/a';
/**
 * Compare one parsed Path_Profile (run under the spin–orbit preset) with its
 * REF2 barrier and reaction-energy entries.
 * @param {string} reaction
 * @param {import('../parse.js').PathProfile} p
 * @param {(id: string) => any} [ref]
 */
export function checkT66Reaction(reaction, p, ref = refEntry) {
  const ids = t66Refs(reaction);
  const parts = [
    ['barrier', p.barrier_kj, ref(ids.barrier)],
    ['reaction', p.reaction_kj, ref(ids.reaction)],
  ].map(([what, value, entry]) => {
    const band = bandOf(entry);
    return { what, value, entry, band, pass: withinBand(value, band) };
  });
  /** @type {Record<string, any>} */
  const metrics = {
    [`${reaction}_barrier_kj`]: p.barrier_kj,
    [`${reaction}_reaction_kj`]: p.reaction_kj,
    [`${reaction}_barrier_nr_kj`]: p.barrier_nr_kj,
    [`${reaction}_reaction_nr_kj`]: p.reaction_nr_kj,
    [`${reaction}_s_at_ts`]: fmtS(p.s_at_ts),
  };
  if (p.unconverged) metrics[`${reaction}_unconverged`] = p.unconverged;
  const pass = parts.every((x) => x.pass);
  const text = parts
    .map(
      (x) =>
        `${x.what}=${fmt(x.value)} ref=${fmt(x.band.reference)} band=${x.band.text} ${x.pass ? 'ok' : 'out'}`,
    )
    .join('; ');
  return {
    pass,
    metrics,
    expected: Object.fromEntries(parts.map((x) => [x.entry.id, x.band.text])),
    detail: `${reaction}: ${text}; nr barrier=${fmt(p.barrier_nr_kj)} reaction=${fmt(p.reaction_nr_kj)}; s_at_ts=${fmtS(p.s_at_ts)} → ${pass ? 'PASS' : 'FAIL'}`,
  };
}
/**
 * Run one T66 Path_Profile under `T66_CONFIG`; a non-zero exit is a failed part.
 * @param {string} reaction @param {typeof defaultRun} [run]
 */
export async function runT66Reaction(reaction, run = defaultRun) {
  try {
    const { stdout } = await run(withConfig(['--path-profile', reaction], T66_CONFIG));
    return checkT66Reaction(reaction, parsePathProfile(stdout));
  } catch (e) {
    if (e instanceof SimError)
      return {
        pass: false,
        metrics: { [`${reaction}_exit`]: e.code },
        expected: {},
        detail: `${reaction}: ${stderrDetail(e.stderr)}`,
      };
    throw e;
  }
}
/**
 * T66: all three reactions must pass both REF2 comparisons.
 * @param {typeof defaultRun} [run]
 */
export async function runT66(run = defaultRun) {
  const parts = await Promise.all(T66_REACTIONS.map((r) => runT66Reaction(r, run)));
  const passed = parts.filter((x) => x.pass).length;
  return {
    pass: passed === parts.length,
    metrics: Object.assign(
      { config: T66_CONFIG, reactions: `${passed}/${parts.length}` },
      ...parts.map((x) => x.metrics),
    ),
    expected: Object.assign({}, ...parts.map((x) => x.expected)),
    detail: [`config=${T66_CONFIG}`, ...parts.map((x) => x.detail)].join('\n  '),
  };
}
/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([
  {
    id: 'T66',
    kind: 'target',
    name: 'spin–orbit barriers vs REF2 (oh_h2, cl_h2, o_h2 under so-quench)',
    run: () => runT66(),
  },
]);
/** Register this file's tests in `reg`. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
