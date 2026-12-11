/**
 * One Full_Tier entry from a NUBASE2020 row and the AME2020 tables (task
 * 11.1, design Component 14, Req 26.1, 26.2, 27.1).
 * @module scripts/tables/subatomic/fullEntry
 */
import { U_KEV } from './entry.js';
import { fraction, parseItems } from './fullBranch.js';
import { NUCLEON_KINDS, kindOf } from './fullKinds.js';
import { fullQ } from './fullQ.js';
import { hyp } from './modeBranches.js';

/** Half-lives below this count as "below 1 ns" in the unbound rule. */
export const UNBOUND_BELOW_S = 1e-9;

/**
 * Particle_Unbound_Nuclide rule (Component 14): a ground state whose
 * half-life is `p-unst`, or that has no measured half-life or one below
 * 1 ns, and whose every listed mode (measured or `?`) is direct emission of
 * n, 2n, 3n, 4n, p, 2p or 3p.
 * @param {import('./fullHalfLife.js').HalfLife} hl
 * @param {string[]} kinds - mode keys
 */
export function isUnbound(hl, kinds) {
  if (hl.text === 'p-unst') return true;
  const short = !hl.measured || /** @type {number} */ (hl.s) < UNBOUND_BELOW_S;
  return short && kinds.length > 0 && kinds.every((k) => NUCLEON_KINDS.has(k));
}

/**
 * @param {any} nb - parsed NUBASE row (`parseNubase`)
 * @param {import('./fullHalfLife.js').HalfLife} hl - its half-life (`halfLife(nb.raw)`)
 * @param {{ ame: Map<string, any>, rct1: Map<string, any>, rct2: Map<string, any>,
 *   zOfSym: Map<string, number>, mass: (z: number, a: number) => any }} src
 */
export function fullEntry(nb, hl, src) {
  const { z, a, isomer: iso } = nb;
  const gs = src.mass(z, a);
  if (!gs) throw new Error(`${nb.name}: no AME2020 mass`);
  if (iso && (!nb.exc || !nb.excUnc))
    throw new Error(`${nb.name}${nb.state}: no excitation energy`);
  const exc = iso ? nb.exc.value : 0,
    excUnc = iso ? nb.excUnc.value : 0;
  const nuc = { z, a, exc, excUnc };
  const modes = parseItems(nb.raw.br).map((it) => {
    const kind = kindOf(it.key, src.zOfSym);
    const q = fullQ(nuc, kind, src);
    return {
      key: kind.key,
      op: it.op,
      text: it.text,
      unc: it.unc,
      estimated: it.estimated,
      branch: it.text === null ? 0 : fraction(it.text),
      kind,
      dz: kind.dz === null ? null : z + kind.dz,
      dn: kind.dz === null ? null : a + kind.da - (z + kind.dz),
      q,
    };
  });
  return {
    z,
    n: a - z,
    a,
    iso,
    name: `${nb.name}${iso ? nb.state : ''}`,
    // Isomer: ground-state mass + E_exc/(u c²), to 1e-12 u; uncertainty to 3 digits (as entry.js).
    mass: iso ? Math.round((gs.u + exc / U_KEV) * 1e12) / 1e12 : gs.u,
    massUnc: iso ? Number(hyp(gs.unc, excUnc / U_KEV).toPrecision(3)) : gs.unc,
    massEst: gs.est || (iso > 0 && (nb.exc.estimated || nb.excUnc.estimated)),
    hl,
    abundance: nb.abundance,
    modes,
    unbound:
      iso === 0 &&
      isUnbound(
        hl,
        modes.map((m) => m.key),
      ),
    detailed: null,
  };
}
