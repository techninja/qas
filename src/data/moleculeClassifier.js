/**
 * Connected-cluster → molecule classifier.
 * @module data/moleculeClassifier
 */

import { MOLECULE_BY_KEY } from '#data/moleculeCatalog.js';
import { ELEMENTS } from '#data/elements.js';
import { DISPLAY_ELEMENTS } from '#data/elementsDisplay.js';
import { unsupportedElementOf } from '#data/elementsUnsupported.js';

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/**
 * The charge a lone ion's formula shows (subatomic-expansion checkpoint 12):
 * the magnitude of an integer charge of 2 or more (He²⁺, Mg²⁺, O²⁻), else
 * the sign as before, `plus` for a positive charge. Display only: the
 * cluster `key`, which the expected products match, stays the symbol.
 * @param {number} q @param {string} plus
 */
function ionCharge(q, plus) {
  const m = Math.abs(q);
  if (!Number.isInteger(m) || m < 2) return q > 0 ? plus : '⁻';
  return `${String(m).replace(/\d/g, (d) => SUP[Number(d)])}${q > 0 ? '⁺' : '⁻'}`;
}

/**
 * @param {{ symbol:string, mass:number, charge:number }[]} atoms
 * @returns {typeof import('#data/moleculeCatalog.js').MOLECULE_CATALOG[0]}
 */
export function classifyCluster(atoms) {
  const stub = (key, formula, macroName, wikiUrl, description) => ({
    key,
    formula,
    macroName,
    wikiUrl,
    description,
    atoms: [],
    bonds: [],
  });

  if (atoms.length === 1) {
    const a = atoms[0];
    if (a.symbol === 'Ar') return MOLECULE_BY_KEY['Ar'];
    if (a.symbol === 'H' && a.charge > 0)
      return stub(
        'H+',
        'H⁺',
        'Bare Proton',
        'https://en.wikipedia.org/wiki/Hydronium',
        'Unbound hydrogen nucleus; rapidly protonates water to form H₃O⁺.',
      );
    // He, Li, Be, B, Ne (a transmuted atom, subatomic task 1.14) and every
    // Unsupported_Element by its IUPAC name (Xe, task 11.7) form no bonds here.
    const shown = DISPLAY_ELEMENTS[a.symbol] ?? unsupportedElementOf(a.symbol);
    if (shown)
      return stub(
        a.symbol,
        a.charge ? `${a.symbol}${ionCharge(a.charge, '⁺')}` : a.symbol,
        `${shown.name} ${a.charge ? 'Ion' : 'Atom'}`,
        `https://en.wikipedia.org/wiki/${shown.name}`,
        `Lone ${shown.name.toLowerCase()}; every pair with it is non-bonding in this model.`,
      );
    const el = ELEMENTS[a.symbol]?.name ?? a.symbol;
    return stub(
      a.symbol,
      a.charge !== 0 ? `${a.symbol}${ionCharge(a.charge, '+')}` : `${a.symbol}·`,
      `${el} ${a.charge !== 0 ? 'Ion' : 'Radical'}`,
      `https://en.wikipedia.org/wiki/${el}`,
      `Unbonded ${el.toLowerCase()} species seeking valence completion.`,
    );
  }

  const counts = {};
  let netCharge = 0,
    dCount = 0;
  atoms.forEach((a) => {
    counts[a.symbol] = (counts[a.symbol] || 0) + 1;
    netCharge += a.charge;
    if (a.symbol === 'H' && a.mass === 2) dCount++;
  });
  const { C: c = 0, H: h = 0, O: o = 0, F: f = 0, Na: na = 0, Cl: cl = 0 } = counts;
  const n = atoms.length;

  if (n === 3 && h === 2 && o === 1)
    return dCount === 2 ? MOLECULE_BY_KEY['D2O'] : MOLECULE_BY_KEY['H2O'];
  if (n === 4 && h === 3 && o === 1) return MOLECULE_BY_KEY['H3O+'];
  if (n === 2 && h === 1 && o === 1)
    return netCharge < 0
      ? MOLECULE_BY_KEY['OH-']
      : stub(
          'OH',
          '•OH',
          'Hydroxyl',
          'https://en.wikipedia.org/wiki/Hydroxide',
          'Diatomic O–H species.',
        );
  if (n === 2 && h === 1 && f === 1) return MOLECULE_BY_KEY['HF'];
  if (n === 2 && h === 1 && cl === 1) return MOLECULE_BY_KEY['HCl'];
  if (n === 2 && na === 1 && cl === 1) return MOLECULE_BY_KEY['NaCl'];
  if (n === 2 && na === 1 && f === 1) return MOLECULE_BY_KEY['NaF'];
  if (n === 3 && na === 1 && o === 1 && h === 1) return MOLECULE_BY_KEY['NaOH'];
  if (n === 5 && c === 1 && h === 4) return MOLECULE_BY_KEY['CH4'];
  if (n === 3 && c === 1 && o === 2) return MOLECULE_BY_KEY['CO2'];
  if (n === 2 && c === 1 && o === 1) return MOLECULE_BY_KEY['CO'];
  if (n === 4 && h === 2 && o === 2) return MOLECULE_BY_KEY['H2O2'];
  if (n === 2 && h === 2) return MOLECULE_BY_KEY['H2'];
  if (n === 2 && o === 2) return MOLECULE_BY_KEY['O2'];
  if (n === 3 && o === 3)
    return stub(
      'O3',
      'O₃',
      'Ozone',
      'https://en.wikipedia.org/wiki/Ozone',
      'Triatomic oxygen; bent geometry, strong UV absorber.',
    );
  if (n === 2 && f === 2) return MOLECULE_BY_KEY['F2'];
  if (n === 2 && cl === 2) return MOLECULE_BY_KEY['Cl2'];

  const allSymbols = [...new Set(atoms.map((a) => a.symbol))].sort((a, b) =>
    a === 'C' ? -1 : b === 'C' ? 1 : a === 'H' ? -1 : b === 'H' ? 1 : a.localeCompare(b),
  );
  const hill = allSymbols.map((s) => s + (counts[s] > 1 ? counts[s] : '')).join('');
  return stub(
    hill,
    hill,
    hill,
    'https://en.wikipedia.org/wiki/Glossary_of_chemical_formulae',
    'Transiently bonded molecular intermediate.',
  );
}
