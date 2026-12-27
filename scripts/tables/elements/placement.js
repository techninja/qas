/**
 * The Placement_Default of each element (subatomic-expansion task 13.7, Req
 * 43.1, 43.2, 43.9; design Component 25, OD21): the nuclide a placed atom of
 * Z gets, from the Full_Tier (`reference/nuclides.full.v1.json`), with the
 * rule that chose it. `build.js` and `check.js` attach it to the
 * Element_Display_Records as `place: { n, a, reason }`. The rules, in order:
 *
 * 1. `abundant`: Z has a primordial isotope (a NUBASE2020 abundance): the
 *    most abundant, as the kernel's `composition::natural_index` takes it.
 * 2. `measured`: among the bound ground states of Z whose half-life is
 *    measured (not estimated `#`, not a limit or approximate, not missing),
 *    the longest-lived one whose dominant decay mode has a measured Q-value
 *    (an AME2020 source without `#`) or is spontaneous fission, which has no
 *    Q. The dominant mode is the largest listed branch, `~x` read as x, `?`
 *    as 0 and a limit as half its bound; the first listed wins a tie.
 * 3. `natural`: otherwise `natural_index(Z)`, the longest-lived bound
 *    ground state, estimates included (no element needs it in the
 *    committed table).
 *
 * A tie in abundance or half-life goes to the lower N, as in the kernel. So
 * ²⁹⁴Og (0.7 ms, Q_α measured) is oganesson's default where `natural_index`
 * gives ²⁹⁵Og (680 ms, Q_α estimated); 10 elements differ from it, all from
 * nobelium up. Pure, but for `readFullTier`.
 * @module scripts/tables/elements/placement
 */
import { readFileSync } from 'node:fs';
import { FULL_JSON } from './sources.js';
import { Z_MAX } from './records.js';

/** @typedef {{ n: number, a: number, reason: 'abundant' | 'measured' | 'natural' }} Place */

/** The rules in the order they are tried. */
export const RULES = Object.freeze(['abundant', 'measured', 'natural']);

/** The committed Full_Tier JSON, parsed. */
export const readFullTier = () => JSON.parse(readFileSync(FULL_JSON, 'utf8'));

/** A branch as the dominant-mode rule reads it: `~x` → x, `?` → 0, `<x` or `>x` → x / 2. @param {string} t */
export function branchValue(t) {
  if (t === '?') return 0;
  const v = Number(t.replace(/^[~<>]|#$/g, ''));
  return /^[<>]/.test(t) ? v / 2 : v;
}

/** The dominant item of a mode list: the largest branch, the first on a tie. @param {any[][]} modes */
export function dominantMode(modes) {
  return modes.reduce(
    (best, m) => (!best || branchValue(m[1]) > branchValue(best[1]) ? m : best),
    null,
  );
}

/** The item is fission or has a measured Q-value (`q_src` without `#`). @param {any[] | null} m */
export const measuredDecay = (m) =>
  Boolean(m) && (m[0] === 'SF' || (m[5] !== null && !String(m[7]).endsWith('#')));

const ground = (/** @type {any[]} */ r) => r[2] === 0;
const bound = (/** @type {any[]} */ r) => !r[4].includes('U');
/** The kernel's `half_life_s`: +∞ stable, NaN none. @param {any[]} r */
const seconds = (r) => (r[4].includes('S') ? Infinity : (r[7][3] ?? NaN));
/** The row with the largest `key`, the first on a tie, or null. @param {any[][]} rows @param {(r: any[]) => number} key */
const most = (rows, key) => rows.reduce((b, r) => (!b || key(r) > key(b) ? r : b), null);

/**
 * The Placement_Default of every Z from 1 to 118, with the rule's checks:
 * each is a bound Full_Tier ground state of its Z (Req 43.9).
 * @param {any} doc  parsed `reference/nuclides.full.v1.json`
 * @returns {{ places: Place[], errors: string[] }}
 */
export function placementDefaults(doc) {
  /** @type {Map<number, any[][]>} */
  const byZ = new Map();
  for (const r of doc.nuclides) byZ.set(r[0], [...(byZ.get(r[0]) ?? []), r]);
  /** @type {Place[]} */
  const places = [];
  const errors = [];
  for (let z = 1; z <= Z_MAX; z++) {
    const gs = (byZ.get(z) ?? []).filter(ground);
    const abundant = most(
      gs.filter((r) => r[8]?.[0] > 0),
      (r) => r[8][0],
    );
    const measured = most(
      gs
        .filter((r) => bound(r) && !/[eln]/.test(r[4]) && r[7][3] !== null)
        .filter((r) => measuredDecay(dominantMode(r[9]))),
      (r) => r[7][3],
    );
    const natural = most(
      gs.filter((r) => bound(r) && !Number.isNaN(seconds(r))),
      seconds,
    );
    const [pick, reason] = abundant
      ? [abundant, 'abundant']
      : measured
        ? [measured, 'measured']
        : [natural, 'natural'];
    if (!pick || !bound(pick)) {
      errors.push(`Z ${z}: no bound ground state for a Placement_Default`);
      continue;
    }
    places.push({ n: pick[1], a: z + pick[1], reason: /** @type {Place['reason']} */ (reason) });
  }
  return { places, errors };
}

/**
 * The records with their `place` (Z order), and any problem.
 * @template {{ z: number }} R
 * @param {R[]} records @param {any} doc
 * @returns {{ records: (R & { place: Place })[], errors: string[] }}
 */
export function withPlacement(records, doc) {
  const { places, errors } = placementDefaults(doc);
  const out = records.map((r) => ({ ...r, place: places[r.z - 1] }));
  for (const r of out) if (!r.place) errors.push(`Z ${r.z}: no Placement_Default`);
  return { records: out, errors };
}
