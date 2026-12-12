/**
 * Electron configuration from an electron count (subatomic-expansion task
 * 1.13, Req 2.5, 23.4): the kernel's `composition::subshell_occupancy`,
 * ported so the Inspector shows the occupancy the kernel uses without a
 * kernel call. Subshells fill in Madelung order to 2(2l + 1) each, the
 * Aufbau rule without its exceptions; the text lists them in (n, l) order
 * after a noble-gas core from [Ne] up, as the element cards do
 * ("[Ar] 3d⁶ 4s²").
 *
 * The filling is exact for the neutral ground state of every Element_Table
 * element (the first exceptions are Cr and Cu). It is illustrative for a
 * d- or f-block cation, which really loses its outer s electrons first, and
 * for the neutral exceptions; `configIllustrative` says when.
 * @module sim/shellConfig
 */
import { superscript } from '#sim/nuclideFormat.js';

/** Subshells (n, l) in Madelung order, as `composition::SUBSHELLS`. */
export const SUBSHELLS = Object.freeze(
  [
    [1, 0],
    [2, 0],
    [2, 1],
    [3, 0],
    [3, 1],
    [4, 0],
    [3, 2],
    [4, 1],
    [5, 0],
    [4, 2],
    [5, 1],
    [6, 0],
    [4, 3],
    [5, 2],
    [6, 1],
    [7, 0],
    [5, 3],
    [6, 2],
    [7, 1],
  ].map((s) => Object.freeze(s)),
);
const L_NAMES = 'spdf';
/** Noble-gas cores used as a prefix, largest first: [electrons, symbol]. */
const CORES = [
  [86, 'Rn'],
  [54, 'Xe'],
  [36, 'Kr'],
  [18, 'Ar'],
  [10, 'Ne'],
];
/**
 * Neutral ground states that break the Madelung order: Cr, Cu, Nb, Mo, Ru, Rh, Pd, Ag, La, Ce,
 * Gd, Pt, Au, and past Z 86 (task 11.10, design Component 16) Ac, Th, Pa, U, Np, Cm, Lr.
 */
const EXCEPTIONS = new Set([24, 29, 41, 42, 44, 45, 46, 47, 57, 58, 64, 78, 79, 89, 90, 91, 92, 93, 96, 103]); // prettier-ignore
/** Whether neutral element `z` breaks the Madelung order. @param {number} z */
export const madelungException = (z) => EXCEPTIONS.has(z);

/**
 * Occupancy of each `SUBSHELLS` entry for `ne` electrons (beyond 118 are not
 * placed), as `composition::subshell_occupancy`.
 * @param {number} ne
 * @returns {number[]}
 */
export function subshellOccupancy(ne) {
  let left = Math.max(0, Math.min(255, Math.trunc(ne)));
  return SUBSHELLS.map(([, l]) => {
    const take = Math.min(left, 2 * (2 * l + 1));
    left -= take;
    return take;
  });
}

/**
 * The configuration text of `ne` electrons: "1s²", "[Ne] 3s¹",
 * "[Ar] 3d⁶ 4s²"; "no electrons" for a bare nucleus.
 * @param {number} ne
 */
export function configText(ne) {
  if (ne <= 0) return 'no electrons';
  const occ = subshellOccupancy(ne);
  const core = CORES.find(([n]) => n < ne);
  const inCore = new Set();
  for (let k = 0, left = core?.[0] ?? 0; left > 0; k++) {
    inCore.add(k);
    left -= occ[k];
  }
  return [
    ...(core ? [`[${core[1]}]`] : []),
    ...SUBSHELLS.map((s, k) => [s, k])
      .filter(([, k]) => occ[k] > 0 && !inCore.has(k))
      .sort(([a], [b]) => a[0] - b[0] || a[1] - b[1])
      .map(([[n, l], k]) => `${n}${L_NAMES[l]}${superscript(occ[k])}`),
  ].join(' ');
}

/** d- or f-block element (Z ≤ 118). @param {number} z */
export const dfBlock = (z) =>
  (z >= 21 && z <= 30) || (z >= 39 && z <= 48) || (z >= 57 && z <= 80) || (z >= 89 && z <= 112);

/**
 * Whether the Madelung filling of element `z` with net charge `net` is
 * illustrative: a d- or f-block ion, or a neutral Madelung exception.
 * @param {number} z @param {number} net
 */
export const configIllustrative = (z, net) => dfBlock(z) && (net !== 0 || EXCEPTIONS.has(z));
