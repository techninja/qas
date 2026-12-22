/** Phase A Path_Profile barrier helpers split from phaseA1.js. */
import { SimError, run as defaultRun, stderrDetail } from '../harness.js';
import { parsePathProfile } from '../parse.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { refEntry } from './baselineT3.js';
import { withConfig } from './baseline.js';

/** Reference entry of each Path_Profile barrier check. */
export const BARRIER_REFS = Object.freeze({
  oh_h2: 'rxn.oh_h2.barrier',
  cl_h2: 'rxn.cl_h2.barrier',
  h_cl2: 'rxn.h_cl2.activation_energy',
});
export const fmt = (/** @type {number | null | undefined} */ x) =>
  x === null || x === undefined ? 'n/a' : (+x.toPrecision(4)).toString();
/**
 * Run `qas_sim --path-profile <reaction> --config <ctx.config>` and parse it.
 * @param {string} reaction
 * @param {{ config?: string | null }} [ctx]
 * @param {typeof defaultRun} [run]
 * @returns {Promise<import('../parse.js').PathProfile>}
 */
export async function pathBarrier(reaction, ctx = {}, run = defaultRun) {
  const { stdout } = await run(withConfig(['--path-profile', reaction], ctx.config));
  return parsePathProfile(stdout);
}
/**
 * Compare a parsed Path_Profile's barrier with a reference entry.
 * @param {string} reaction
 * @param {import('../parse.js').PathProfile} p
 * @param {any} [entry] - Defaults to the entry of `BARRIER_REFS[reaction]`.
 */
export function checkBarrier(reaction, p, entry = refEntry(BARRIER_REFS[reaction])) {
  const band = bandOf(entry);
  const pass = p.barrier !== null && withinBand(p.barrier, band);
  const src = p.barrier_nr_kj !== null ? 'barrier_nr_kj' : 'barrier_kj';
  return {
    pass,
    metrics: {
      [`${reaction}_barrier_kj`]: p.barrier,
      ...(p.unconverged ? { unconverged: p.unconverged } : {}),
    },
    expected: { [entry.id]: band.text },
    detail: `${reaction} ${src}=${fmt(p.barrier)} ${p.reaction_nr_kj !== null ? `reaction_nr_kj=${fmt(p.reaction_nr_kj)}` : `reaction_kj=${fmt(p.reaction_kj)}`} ref=${fmt(band.reference)} band=${band.text} → ${pass ? 'PASS' : 'FAIL'}`,
  };
}
/**
 * Run one Path_Profile and check its barrier; a non-zero exit is a failed result.
 * @param {string} reaction @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run]
 */
export async function runBarrierCheck(reaction, ctx = {}, run = defaultRun) {
  try {
    return checkBarrier(reaction, await pathBarrier(reaction, ctx, run));
  } catch (e) {
    if (e instanceof SimError)
      return {
        pass: false,
        metrics: { exit: e.code },
        expected: {},
        detail: stderrDetail(e.stderr),
      };
    throw e;
  }
}
