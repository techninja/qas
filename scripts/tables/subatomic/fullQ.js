/**
 * Q-value of one Full_Tier decay mode (task 11.1, design Component 14),
 * from the neutral-atom masses: Q = (M_parent − M_daughter − Σ M_emitted)·u c²,
 * where an emitted nucleon or light nucleus counts as its atom (n, ¹H, ²H,
 * ³H, ³He, ⁴He, a cluster's atom) and electrons balance in the atomic
 * masses (so β⁺ and EC both have Q = Q_EC). Where AME2020 tabulates the
 * mode's energy it is taken from there: Q_β⁻ and Q_EC from mass_1, Q_α,
 * −S_2n, −S_2p, Q_2β⁻, Q_εp and Q_β⁻n from rct1, −S_n and −S_p from
 * rct2_1. An isomer adds its excitation energy; IT is that energy.
 * @module scripts/tables/subatomic/fullQ
 */
import { U_KEV } from './entry.js';
import { hyp, r6 } from './modeBranches.js';

/** Round a mass-derived energy to 1e-4 keV (0.1 eV). @param {number} x */
const r4 = (x) => Math.round(x * 1e4) / 1e4;
/** Light nuclei emitted by the kinds, as (Z, A) of their atom. */
const ATOM = { n: [0, 1], p: [1, 1], d: [1, 2], t: [1, 3], h: [2, 3], a: [2, 4] };
/** AME2020 column of each kind: [file, field, sign]; `qb` reads mass_1 Q_β⁻. */
const COLUMN = {
  'B-': ['self', 'qb', 1],
  'B+': ['down', 'qb', -1],
  EC: ['down', 'qb', -1],
  'e+': ['down', 'qb', -1],
  A: ['rct1', 'qa', 1],
  '2n': ['rct1', 's2n', -1],
  '2p': ['rct1', 's2p', -1],
  '2B-': ['rct1', 'q2bm', 1],
  'B+p': ['rct1', 'qep', 1],
  'B-n': ['rct1', 'qbmn', 1],
  n: ['rct2', 'sn', -1],
  p: ['rct2', 'sp', -1],
};

/**
 * The (Z, A) of every atom that leaves with the daughter.
 * @param {{ emitted: string[], cluster: { z: number, a: number }|null }} kind
 * @returns {[number, number][]}
 */
export const emittedAtoms = (kind) =>
  kind.cluster
    ? [[kind.cluster.z, kind.cluster.a]]
    : kind.emitted.filter((p) => p in ATOM).map((p) => ATOM[p]);

/**
 * @param {{ z: number, a: number, exc: number, excUnc: number }} nuc - parent (exc 0 for a ground state)
 * @param {any} kind - from `kindOf`
 * @param {{ mass: (z: number, a: number) => { u: number, unc: number, est: boolean }|undefined,
 *   ame: Map<string, any>, rct1: Map<string, any>, rct2: Map<string, any> }} src
 * @returns {{ q: number, unc: number, src: string, est: boolean }|null} null when not defined
 */
export function fullQ(nuc, kind, src) {
  if (kind.key === 'IT') return { q: nuc.exc, unc: nuc.excUnc, src: 'x', est: false };
  if (kind.dz === null) return null;
  const col = COLUMN[kind.key];
  if (col) {
    const [file, field, sign] = col;
    const v = tabulated(nuc, file, field, src);
    if (v) {
      const q = r6(sign * v.value + nuc.exc);
      return {
        q,
        unc: r6(hyp(v.unc, nuc.excUnc)),
        src: file === 'rct2' ? '2' : file === 'rct1' ? '1' : 'm',
        est: v.estimated,
      };
    }
  }
  const parts = [[nuc.z + kind.dz, nuc.a + kind.da], ...emittedAtoms(kind)].map(([z, a]) =>
    src.mass(z, a),
  );
  const parent = src.mass(nuc.z, nuc.a);
  if (!parent || parts.some((p) => !p)) return null;
  const m = parent.u - parts.reduce((s, p) => s + p.u, 0);
  const unc = hyp(parent.unc, ...parts.map((p) => p.unc)) * U_KEV;
  return {
    q: r4(m * U_KEV + nuc.exc),
    unc: r4(hyp(unc, nuc.excUnc)),
    src: 'c',
    est: parent.est || parts.some((p) => p.est),
  };
}

/** The AME2020 value of `field` for the parent (or, for `down`, the Z − 1 isobar). */
function tabulated(nuc, file, field, src) {
  if (file === 'self' || file === 'down') {
    const row = src.ame.get(`${nuc.z - (file === 'down' ? 1 : 0)}-${nuc.a}`);
    if (!row?.qBeta || !row.qBetaUnc) return null;
    return {
      value: row.qBeta.value,
      unc: row.qBetaUnc.value,
      estimated: row.qBeta.estimated || row.qBetaUnc.estimated,
    };
  }
  return src[file].get(`${nuc.z}-${nuc.a}`)?.[field] ?? null;
}
