/**
 * Formula keys and display labels of the Slingshot reference energies
 * (canvas-first-ui Req 8.4; split from sandboxFieldAimEnergy.js, which
 * re-exports the public names). A formula key lists the elements
 * alphabetically with their counts ("HO" for OH, "H2O2"), so a species in
 * the scene and a Reference_Dataset reactant compare as strings. Pure.
 * @module pages/sandbox/sandboxFieldAimFormula
 */

/** Alphabetical formula key of element counts ("HO" for OH, "H2O2"). @param {Map<string, number>} c */
const keyOf = (c) =>
  [...c.keys()]
    .sort()
    .map((s) => `${s}${c.get(s) > 1 ? c.get(s) : ''}`)
    .join('');

/** Formula key of a list of element symbols. @param {Iterable<string>} symbols */
export function formulaOfSymbols(symbols) {
  const c = new Map();
  for (const s of symbols) c.set(s, (c.get(s) ?? 0) + 1);
  return keyOf(c);
}

/** Formula key of a formula string; a state in parentheses ("O(3P)") is dropped. @param {string} s */
export function formulaOfString(s) {
  const c = new Map();
  for (const [, el, n] of s.replace(/\(.*?\)/g, '').matchAll(/([A-Z][a-z]?)(\d*)/g)) {
    c.set(el, (c.get(el) ?? 0) + (Number(n) || 1));
  }
  return keyOf(c);
}

const SUB = '₀₁₂₃₄₅₆₇₈₉';
/** Display form: state dropped, digits subscripted, "->" as an arrow. @param {string} s */
export const prettyFormula = (s) =>
  s
    .replace(/\(.*?\)/g, '')
    .replace(/->/g, '→')
    .replace(/([A-Za-z])(\d+)/g, (_, c, d) => c + [...d].map((x) => SUB[+x]).join(''));

/** "O–H", "C–H", "H–H": the non-H element first, else alphabetical. @param {string} a @param {string} b */
export const bondLabel = (a, b) =>
  [a, b].sort((x, y) => Number(x === 'H') - Number(y === 'H') || x.localeCompare(y)).join('–');
