/**
 * Connected-cluster → molecule classifier.
 * @module data/moleculeClassifier
 */

import { MOLECULE_BY_KEY } from '#data/moleculeCatalog.js';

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
    const names = {
      H: 'Hydrogen',
      C: 'Carbon',
      O: 'Oxygen',
      F: 'Fluorine',
      Na: 'Sodium',
      Cl: 'Chlorine',
      Ar: 'Argon',
    };
    const el = names[a.symbol] || a.symbol;
    return stub(
      a.symbol,
      a.charge !== 0 ? `${a.symbol}${a.charge > 0 ? '+' : '⁻'}` : `${a.symbol}·`,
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
  if (n === 2 && f === 2) return MOLECULE_BY_KEY['F2'];
  if (n === 2 && cl === 2) return MOLECULE_BY_KEY['Cl2'];

  const order = ['C', 'H', 'O', 'F', 'Na', 'Cl', 'Ar'];
  const hill = order
    .filter((s) => counts[s])
    .map((s) => s + (counts[s] > 1 ? counts[s] : ''))
    .join('');
  return stub(
    hill,
    hill,
    `Cluster (${hill})`,
    'https://en.wikipedia.org/wiki/Glossary_of_chemical_formulae',
    'Transiently bonded molecular intermediate.',
  );
}
