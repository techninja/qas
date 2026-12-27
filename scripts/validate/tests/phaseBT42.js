/** Phase B Target_Test T42 split from phaseB.js. */
import { SimError, run as defaultRun, stderrDetail } from '../harness.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { refEntry } from './baselineT3.js';
import { fmt, modelOf, relaxScene } from './phaseBRelax.js';

/** T42 molecules: scene, formula of the reported molecule, reference entry. */
export const T42_MOLECULES = Object.freeze([
  { scene: 'mol_h2o', formula: 'H2O', ref: 'dipole.H2O' },
  { scene: 'mol_hf', formula: 'HF', ref: 'dipole.HF' },
  { scene: 'mol_hcl', formula: 'HCl', ref: 'dipole.HCl' },
  { scene: 'mol_nh3', formula: 'H3N', ref: 'dipole.NH3' },
  { scene: 'mol_nacl', formula: 'ClNa', ref: 'dipole.NaCl' },
]);
/**
 * T42 check of one molecule's relax report against its entry.
 * @param {{ scene: string, formula: string, ref: string }} mol
 * @param {import('../parse.js').Relax} r @param {any} [entry]
 */
export function checkDipole(mol, r, entry = refEntry(mol.ref)) {
  const band = bandOf(entry);
  const m = r.molecules.find((x) => x.formula === mol.formula);
  const mu = m?.dipoleD ?? null;
  const ok = mu !== null && withinBand(mu, band);
  const why = !m
    ? `no ${mol.formula} molecule`
    : !r.converged
      ? `not converged (fmax ${r.header.fmax_kj_pm})`
      : '';
  const pass = ok && r.converged;
  return {
    pass,
    mu,
    model: modelOf(r),
    band,
    text: `${mol.scene}: ${pass ? 'PASS' : 'FAIL'} dipole_D=${fmt(mu)} ref=${fmt(band.reference)} band=${band.text} model=${modelOf(r)}${why ? ` (${why})` : ''}`,
  };
}
/** T42: every molecule's relaxed |μ| within its band. @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run] */
export async function runT42(ctx = {}, run = defaultRun) {
  /** @type {Record<string, unknown>} */ const metrics = {};
  /** @type {Record<string, string>} */ const expected = {};
  const lines = [];
  let pass = true;
  for (const mol of T42_MOLECULES) {
    try {
      const c = checkDipole(mol, await relaxScene(mol.scene, ctx, run));
      metrics[`${mol.formula}_dipole_D`] = c.mu === null ? null : +c.mu.toPrecision(6);
      metrics[`${mol.formula}_model`] = c.model;
      expected[mol.ref] = c.band.text;
      lines.push(c.text);
      pass &&= c.pass;
    } catch (e) {
      if (!(e instanceof SimError)) throw e;
      pass = false;
      metrics[`${mol.formula}_exit`] = e.code;
      lines.push(`${mol.scene}: FAIL ${stderrDetail(e.stderr)}`);
    }
  }
  return { pass, metrics, expected, detail: lines.join('\n  ') };
}

export const T42 = Object.freeze({
  id: 'T42',
  kind: 'target',
  name: 'gas-phase dipole moments of H₂O, HF, HCl, NH₃, NaCl (--relax)',
  run: (ctx) => runT42(ctx),
});
