/**
 * One Nuclide_Table entry from the parsed sources.
 * @module scripts/tables/subatomic/entry
 */
import { SOURCES, RAD_TYPES, livechartFile, livechartKey, livechartUrl } from './sources.js';
import { decayRads } from './parseLivechart.js';
import { buildModes } from './modes.js';
import { idOf, parseId, zOf } from './nuclideList.js';
import { pct } from './parseAmdc.js';
/** CODATA 2018 atomic mass unit energy u·c² (keV) and its uncertainty. */
export const U_KEV = 931494.10242;
export const U_KEV_UNC = 0.00028;
const hyp = (/** @type {number} */ a, /** @type {number} */ b) => Math.sqrt(a * a + b * b);
/**
 * NUBASE2020 decay keys that no Detailed_Tier mode models (task 3.33), with
 * the mode name and the daughter's ΔZ (ΔA = 0). An entry whose every known
 * item is one of them lists them in `unmodelled_modes` and has no `modes`.
 */
export const UNMODELLED = {
  '2B-': { mode: '2beta-', dz: 2 },
  '2B+': { mode: '2beta+', dz: -2 },
};
const NOT_MODELLED =
  'double beta decay is not a Decay_Engine mode; the kernel draws the decision at the half-life and decays nothing';
/** The unmodelled items of NUBASE `items` (an unknown `?` branch skipped). */
function unmodelledModes(
  /** @type {number} */ z,
  /** @type {number} */ a,
  /** @type {any[]} */ items,
) {
  return items
    .filter((b) => b.op !== '?' && UNMODELLED[b.key])
    .map((b) => ({
      mode: UNMODELLED[b.key].mode,
      nubase: b.key,
      daughter: idOf(z + UNMODELLED[b.key].dz, a),
      branch: pct(b.text),
      branch_unc: b.uncText === null ? null : pct(b.uncText),
      reason: NOT_MODELLED,
    }));
}
const AME = 'AME2020 (Wang et al., Chin. Phys. C 45, 030003 (2021))';
const NUBASE = 'NUBASE2020 (Kondev et al., Chin. Phys. C 45, 030001 (2021))';
/**
 * @param {{ ame: Map<string, any>, rct1: Map<string, any>, nubase: Map<string, any>,
 *   read: (file: string) => string }} src
 * @param {string} id - e.g. `Na-24m`
 * @param {string[]} usedBy
 */
export function buildEntry(src, id, usedBy) {
  const { sym, a, isomer } = parseId(id);
  const z = zOf(sym);
  const nb = src.nubase.get(`${z}-${a}-${isomer}`);
  const m = src.ame.get(`${z}-${a}`);
  if (!nb || !m) throw new Error(`${id}: not in NUBASE2020/AME2020`);
  if (m.estimated) throw new Error(`${id}: AME2020 mass is an estimate (#)`);
  const exc = isomer ? nb.exc.value : 0;
  const excUnc = isomer ? nb.excUnc.value : 0;
  const massGs = Number(m.massU),
    massUncGs = Number(`${m.massUncUu}e-6`);
  const key = livechartKey(sym, a);
  const e = {
    id,
    z,
    n: a - z,
    a,
    symbol: sym,
    isomer,
    e_exc_kev: exc,
    e_exc_unc_kev: excUnc,
    // Isomer: ground-state mass + E_exc/(u c²), to 1e-12 u; uncertainty to 3 digits.
    mass_u: isomer ? Math.round((massGs + exc / U_KEV) * 1e12) / 1e12 : massGs,
    mass_unc_u: isomer ? Number(hyp(massUncGs, excUnc / U_KEV).toPrecision(3)) : massUncGs,
    stable: nb.stable,
    half_life_s: nb.stable ? null : nb.half.s,
    half_life_unc_s: nb.stable ? null : nb.half.unc_s,
    half_life: nb.stable ? null : { value: nb.half.value, unit: nb.half.unit, unc: nb.half.unc },
    abundance: nb.abundance?.value ?? null,
    abundance_unc: nb.abundance?.unc ?? null,
    used_by: usedBy,
    modes: [],
    source: nb.stable
      ? {
          citation: `${AME} atomic mass; ${NUBASE} stability and isotopic abundance`,
          doi: SOURCES.ame2020_mass.doi,
          url: SOURCES.ame2020_mass.url,
        }
      : {
          citation: `${AME} atomic mass and Q-values; ${NUBASE} half-life and branching; ENSDF via IAEA LiveChart levels, particle and gamma energies`,
          doi: SOURCES.nubase2020.doi,
          url: livechartUrl(key, 'g').replace(/&rad_types=g$/, ''),
        },
    provenance: {
      mass: isomer ? 'ame2020_mass+nubase2020 (ground-state mass + E_exc/u)' : 'ame2020_mass',
      half_life: nb.stable ? null : 'nubase2020',
      abundance: nb.abundance ? 'nubase2020' : null,
    },
  };
  if (nb.half && !nb.stable && !(nb.half.s > 0)) throw new Error(`${id}: half-life missing`);
  const known = nb.stable ? [] : nb.branches.filter((/** @type {any} */ b) => b.op !== '?');
  const unmodelled = unmodelledModes(z, a, known);
  if (unmodelled.length) {
    // No Detailed_Tier mode, so no ENSDF levels: NUBASE2020 names the modes.
    if (unmodelled.length !== known.length) throw new Error(`${id}: modelled and unmodelled modes`);
    e.source = {
      citation: `${AME} atomic mass; ${NUBASE} half-life and decay modes (not modelled)`,
      doi: SOURCES.nubase2020.doi,
      url: SOURCES.nubase2020.url,
    };
    Object.assign(e.provenance, { modes: 'nubase2020 (not modelled)' });
    return Object.assign(e, { unmodelled_modes: unmodelled });
  }
  if (!nb.stable) {
    const csv = /** @type {any} */ (
      Object.fromEntries(RAD_TYPES.map((t) => [t, src.read(livechartFile(key, t))]))
    );
    const rads = decayRads(csv, exc);
    const massOf = (/** @type {number} */ zz, /** @type {number} */ aa) =>
      Number(src.ame.get(`${zz}-${aa}`).massU);
    const nuc = { z, a, isomer, exc, excUnc, branches: nb.branches };
    e.modes = buildModes(nuc, { ame: src.ame, rct1: src.rct1, rads, massOf });
  }
  return e;
}
