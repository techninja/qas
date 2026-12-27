/** Phase B Target_Test T43 result check. */
import { SimError, run as defaultRun, stderrDetail } from '../harness.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { refEntry } from './baselineT3.js';
import { fmt } from './phaseBRelax.js';
import { scanT43, T43_A_REF, T43_FU, T43_U_REF } from './phaseBT43Scan.js';
export * from './phaseBT43Scan.js';

/**
 * T43 check of a scan: U = (E_ion_ref − E*)/256 and a* against their entries.
 * @param {Awaited<ReturnType<typeof scanT43>>} scan @param {any} [uEntry] @param {any} [aEntry]
 */
export function checkT43(scan, uEntry = refEntry(T43_U_REF), aEntry = refEntry(T43_A_REF)) {
  const uBand = bandOf(uEntry);
  const aBand = bandOf(aEntry);
  const pts = [...scan.coarse, ...scan.fine];
  const p0 = pts[0];
  const v = scan.why ? null : scan.vertex;
  const u = v && p0 ? (p0.eRef - v.e) / T43_FU : null;
  const a = v ? v.a : null;
  // Point nearest the vertex (or box_scale 1) for the charges.
  const near = pts.reduce(
    (b, p) => (Math.abs(p.a - (a ?? 564.02)) < Math.abs(b.a - (a ?? 564.02)) ? p : b),
    p0,
  );
  const uOk = u !== null && withinBand(u, uBand);
  const aOk = a !== null && withinBand(a, aBand);
  const table = scan.coarse
    .map(
      (p) =>
        `s=${p.s} a=${fmt(p.a)} E/N=${fmt(p.e / T43_FU)}${p.converged ? '' : p.chargeFailed ? ' (charge solve failed)' : ' (unconverged)'}`,
    )
    .join('; ');
  return {
    pass: uOk && aOk,
    metrics: {
      lattice_energy_kj: u === null ? null : +u.toPrecision(6),
      lattice_constant_pm: a === null ? null : +a.toPrecision(6),
      e_min_per_fu_kj: v ? +(v.e / T43_FU).toPrecision(6) : null,
      e_ion_ref_per_fu_kj: p0 ? +(p0.eRef / T43_FU).toPrecision(6) : null,
      q_na_e: near?.qNa === null || near?.qNa === undefined ? null : +near.qNa.toPrecision(4),
      model: p0?.model ?? '?',
      unconverged_points: pts.filter((p) => !p.converged).length,
      scan_points: pts.length,
    },
    expected: { [uEntry.id]: uBand.text, [aEntry.id]: aBand.text },
    detail: [
      `U_lattice=${fmt(u)} kJ/mol ref=${fmt(uBand.reference)} band=${uBand.text} → ${uOk ? 'PASS' : 'FAIL'}`,
      `a=${fmt(a)} pm ref=${fmt(aBand.reference)} band=${aBand.text} → ${aOk ? 'PASS' : 'FAIL'}`,
      `model=${p0?.model ?? '?'} q_Na=${fmt(near?.qNa)} e (at box_scale ${near?.s}) E_ion_ref/N=${fmt(p0 ? p0.eRef / T43_FU : null)} kJ/mol${scan.why ? `; ${scan.why}` : ''}`,
      `coarse scan: ${table}`,
    ].join('\n  '),
  };
}
/** T43: box-scale scan of `nacl_crystal` under `ctx.config`. @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run] */
export async function runT43(ctx = {}, run = defaultRun) {
  try {
    return checkT43(await scanT43(ctx, run));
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

export const T43 = Object.freeze({
  id: 'T43',
  kind: 'target',
  name: 'NaCl crystal lattice energy and lattice constant (--relax box-scale scan)',
  run: (ctx) => runT43(ctx),
});
