/** Phase B Target_Test T44 split from phaseB.js. */
import { SimError, run as defaultRun, stderrDetail } from '../harness.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { refEntry } from './baselineT3.js';
import { parseApprovals, readUpgradeTodo } from '../thresholdApprovals.js';
import { fmt, micDist, modelOf, relaxScene } from './phaseBRelax.js';

/** T44 reference entry of the binding energy. */
export const T44_DE_REF = 'water_dimer.D_e';
/**
 * T44 reference entry of the O···O distance (task 5.31): Klopper et al. 2000,
 * R_e = 291.2 ± 0.5 pm. Miliordos & Xantheas 2015 (the `water_dimer.D_e`
 * source) give their geometries only in material that was not accessible.
 * R_OO gates T44 once the T44 `definition` Threshold_Update (task 5.31,
 * approved 2026-11-29, applied by task 5.39) has its row in
 * "Approved Threshold Updates" of UPGRADE_TODO.md; without it R_OO is only
 * reported against this band.
 */
export const T44_R_OO_REF = 'water_dimer.R_OO';
/**
 * True when "Approved Threshold Updates" holds the T44 `definition` row whose
 * new value is the `water_dimer.R_OO` reference (291.2 pm).
 * @param {string} md - Text of `UPGRADE_TODO.md`. @param {number} rRef
 */
export const t44RooApproved = (md, rRef) =>
  parseApprovals(md).some((a) => a.test === 'T44' && a.key === 'definition' && a.value === rRef);
/**
 * T44 check from the dimer and monomer relax reports.
 * Passes when D_e is within its Reference_Tolerance band and both
 * relaxations converged, and, while the T44 R_OO approval row exists in
 * `md`, R_OO is within its band; without the row R_OO is only reported.
 * @param {import('../parse.js').Relax} dimer @param {import('../parse.js').Relax} mono @param {any} [entry]
 * @param {any} [rEntry]
 * @param {string} [md] - Text of `UPGRADE_TODO.md` (default: the repo file).
 */
export function checkT44(
  dimer,
  mono,
  entry = refEntry(T44_DE_REF),
  rEntry = refEntry(T44_R_OO_REF),
  md = readUpgradeTodo(),
) {
  const band = bandOf(entry);
  const rBand = bandOf(rEntry);
  const de = 2 * mono.eKj - dimer.eKj;
  const os = dimer.atoms.filter((a) => a.el === 'O');
  const rOO = os.length === 2 ? micDist(os[0], os[1]) : null;
  const conv = dimer.converged && mono.converged;
  const deOk = withinBand(de, band);
  const rOk = rOO !== null && withinBand(rOO, rBand);
  // R_OO gates only while the approved T44 `definition` row exists (task 5.39).
  const rGates = t44RooApproved(md, rBand.reference);
  const pass = deOk && conv && (!rGates || rOk);
  const why = conv
    ? ''
    : ` (not converged: dimer fmax ${dimer.header.fmax_kj_pm}, monomer fmax ${mono.header.fmax_kj_pm})`;
  return {
    pass,
    metrics: {
      D_e_kj: Number.isFinite(de) ? +de.toPrecision(6) : null,
      R_OO_pm: rOO === null ? null : +rOO.toPrecision(6),
      model: modelOf(dimer),
      dimer_steps: Number(dimer.header.steps),
      converged: conv,
    },
    expected: { [entry.id]: band.text, [rEntry.id]: rBand.text },
    detail: [
      `D_e=${fmt(de)} kJ/mol ref=${fmt(band.reference)} band=${band.text} → ${deOk ? 'PASS' : 'FAIL'}${why}`,
      rGates
        ? `R_OO=${fmt(rOO)} pm ref=${fmt(rBand.reference)} band=${rBand.text} → ${rOk ? 'PASS' : 'FAIL'} (approved Threshold_Update)`
        : `R_OO=${fmt(rOO)} pm ref=${fmt(rBand.reference)} band=${rBand.text} → ${rOk ? 'in band' : 'out of band'}; reported, not gating (no approval row)`,
      `model=${modelOf(dimer)} E_dimer=${fmt(dimer.eKj)} E_monomer=${fmt(mono.eKj)} kJ/mol`,
    ].join('\n  '),
  };
}
/** T44: relax `water_dimer` and `mol_h2o`. @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run] */
export async function runT44(ctx = {}, run = defaultRun) {
  try {
    return checkT44(
      await relaxScene('water_dimer', ctx, run),
      await relaxScene('mol_h2o', ctx, run),
    );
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

export const T44 = Object.freeze({
  id: 'T44',
  kind: 'target',
  name: 'water dimer binding energy and O···O distance (--relax)',
  run: (ctx) => runT44(ctx),
});
