/**
 * Decay modes of one radioactive Nuclide with their fed levels: branches and
 * Q-values from `modeBranches.js`; levels, particle energies and γ cascades
 * from ENSDF (IAEA LiveChart `decay_rads`); β spectra from `betaSpectrum.js`.
 * @module scripts/tables/subatomic/modes
 */
import { betaCdf } from './betaSpectrum.js';
import { cascade } from './parseLivechart.js';
import { idOf } from './nuclideList.js';
import { MODE, PARTICLE, branches, qValue, r6 } from './modeBranches.js';
export { MODE, PARTICLE };
/** A fed level with no ENSDF γ out of it is left out when it carries < this share of its mode. */
export const OMIT_SHARE = 1e-6;
/**
 * Fed levels of one mode, branch fractions within the mode. Levels left out
 * (no γ data, negligible share) are pushed to `omitted`; a level with no γ
 * data and a larger share stops the build.
 */
function levels(mode, nuc, q, rads, massOf, omitted) {
  const zd = nuc.z + MODE[mode].dz;
  if (mode === 'it') {
    const gammas_kev = cascade(rads.gammas, nuc.exc);
    return [{ e_kev: 0, branch: 1, branch_unc: 0, particle_kev: 0, gammas_kev }];
  }
  const by = { 'beta-': rads.betaMinus, 'beta+': rads.betaPlus, ec: rads.ec, alpha: rads.alpha };
  // Highest fed level first, whatever the CSV row order.
  const all = by[mode].length
    ? [...by[mode]].sort((x, y) => y.e - x.e)
    : [{ e: 0, i: 1, unc: 0, derived: true }];
  const total0 = all.reduce((s, x) => s + x.i, 0);
  const list = [];
  for (const l of all) {
    if (l.e <= 0.5 || cascade(rads.gammas, l.e).length) list.push(l);
    else if (l.i / total0 < OMIT_SHARE) {
      const reason = `no ENSDF gamma out of the level; share < ${OMIT_SHARE} of the mode`;
      omitted.push({ e_kev: l.e, intensity_pct: l.i, reason });
    } else {
      throw new Error(
        `Z=${nuc.z} A=${nuc.a} ${mode}: level ${l.e} keV (${l.i}%) has no ENSDF gamma`,
      );
    }
  }
  const total = list.reduce((s, x) => s + x.i, 0);
  return list.map((l) => {
    const out = {
      e_kev: l.e,
      branch: l.i / total,
      branch_unc: typeof l.unc === 'number' ? l.unc / total : null,
    };
    if (mode === 'alpha') {
      // Two-body recoil split of Q − E (atomic masses) when ENSDF lists no α line.
      const md = massOf(zd, nuc.a - 4),
        ma = massOf(2, 4);
      out.particle_kev = l.energy ?? r6(((q - l.e) * md) / (md + ma));
      out.particle_unc_kev = l.energyUnc ?? null;
      if (typeof l.energy !== 'number') {
        out.derivation = 'T_alpha = (Q - E_level) M_d / (M_d + M_alpha), atomic masses';
      }
    } else if (mode === 'ec') out.particle_kev = 0;
    else {
      out.particle_kev = r6(q - l.e);
      out.mean_kev = l.mean ?? null;
      out.transition = l.type || null;
      out.cdf = betaCdf(out.particle_kev, zd, mode === 'beta-' ? 1 : -1);
    }
    out.gammas_kev = cascade(rads.gammas, l.e);
    if (l.derived) {
      out.derivation = [out.derivation, 'no ENSDF branch rows: ground state, branch 1']
        .filter(Boolean)
        .join('; ');
    }
    return out;
  });
}
/**
 * Every decay mode of a radioactive Nuclide.
 * @param {{ z: number, a: number, isomer: number, exc: number, excUnc: number, branches: any[] }} nuc
 * @param {{ ame: Map<string, any>, rct1: Map<string, any>, rads: any, massOf: (z: number, a: number) => number }} ctx
 */
export function buildModes(nuc, { ame, rct1, rads, massOf }) {
  return branches(nuc.branches, rads).map(([mode, branch, branchUnc, why]) => {
    const { q, unc, src } = qValue(mode, nuc, ame, rct1);
    const m = MODE[mode];
    const out = {
      mode,
      daughter: idOf(nuc.z + m.dz, nuc.a + m.da),
      branch,
      branch_unc: branchUnc,
      q_kev: q,
      q_unc_kev: unc,
      emitted: m.emitted,
      absorbed: m.absorbed,
      provenance: { branch: why ? 'nubase2020+ensdf' : 'nubase2020', q: src, levels: 'ensdf' },
    };
    if (why) out.derivation = why;
    const omitted = [];
    out.levels = levels(mode, nuc, q, rads, massOf, omitted);
    if (omitted.length) out.omitted_levels = omitted;
    return out;
  });
}
