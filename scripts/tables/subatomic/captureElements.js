/**
 * Which nuclide a mono-isotopic element row of the NCNR page is
 * (subatomic-expansion task 3.22, Req 31.3; design Component 18). The page
 * gives such an element one row with no mass number: `I` with column 2
 * `100`, or `Tc` with the half-life `(2.3E5 a)` of its one radioisotope.
 * The mass number comes from the committed Full_Tier (NUBASE2020). Pure.
 *
 * - Column 2 `100`: the Z's most abundant ground state, which must hold at
 *   least 99.9 % (²³²Th has 99.98 %).
 * - A half-life: the Z's ground state nearest to it in log half-life, within
 *   a factor 1.25 (Tc's 2.3E5 a is ⁹⁹Tc's 211.1 ky, a factor 1.09).
 * @module scripts/tables/subatomic/captureElements
 */
import { parseConc } from './parseCapture.js';

/** Seconds per year (1 y = 365.24219878 d, as the Full_Tier converts). */
const YEAR_S = 365.24219878 * 86400;

/** Ground states of the Full_Tier by Z: `{ a, abundance, seconds }`. @param {any} full */
export function groundStates(full) {
  /** @type {Map<number, { a: number, abundance: number, seconds: number | null }[]>} */
  const by = new Map();
  for (const r of full.nuclides) {
    if (r[2] !== 0) continue;
    const list = by.get(r[0]) ?? [];
    list.push({ a: r[0] + r[1], abundance: r[8]?.[0] ?? 0, seconds: r[7][3] });
    by.set(r[0], list);
  }
  return by;
}

/**
 * The mass number of a mono-isotopic element row. Throws when no ground
 * state meets the rule.
 * @param {import('./parseCapture.js').NcnrRow} r
 * @param {number} z @param {ReturnType<typeof groundStates>} gs
 */
export function elementA(r, z, gs) {
  const conc = parseConc(r.conc);
  const states = gs.get(z) ?? [];
  if (conc.kind === 'abundance' && conc.pct === 100) {
    const best = [...states].sort((x, y) => y.abundance - x.abundance)[0];
    if (best && best.abundance >= 0.999) return best.a;
  } else if (conc.kind === 'half_life') {
    const want = conc.years * YEAR_S;
    const off = (/** @type {number} */ s) => Math.abs(Math.log(s / want));
    const near = states.filter((s) => s.seconds).sort((x, y) => off(x.seconds) - off(y.seconds));
    if (near[0] && off(near[0].seconds) <= Math.log(1.25)) return near[0].a;
  }
  throw new Error(`NCNR page line ${r.line}: no isotope for ${r.symbol} (${r.conc})`);
}
