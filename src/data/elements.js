/**
 * Grounded atomic element database and bond dissociation energy table.
 *
 * `uffX1` (pm) and `uffD1` (kJ/mol) are the UFF non-bonded distance x_i
 * (Å × 100) and well depth D_i (kcal/mol × 4.184) from Rappé et al., "UFF, a
 * Full Periodic Table Force Field for Molecular Mechanics and Molecular
 * Dynamics Simulations", JACS 114, 10024 (1992), Table 1
 * (https://doi.org/10.1021/ja00051a040). The kernel's `EL_TABLE` (scenes.rs)
 * carries the same values in columns 6 and 7.
 * @module data/elements
 */

import { H_TO_F } from './elementsHtoF.js';
import { NA_TO_CL } from './elementsNatoCl.js';
import { AR_TO_BR } from './elementsArtoBr.js';

/** Element records keyed by symbol, in kernel element order. */
export const ELEMENTS = {
  ...H_TO_F,
  ...NA_TO_CL,
  ...AR_TO_BR,
  I: {
    symbol: 'I',
    name: 'Iodine',
    Z: 53,
    defaultMass: 127,
    isotopes: [127, 131],
    isotopeNames: { 127: 'Iodine-127', 131: 'Iodine-131 (β⁻)' },
    chi: 2.66,
    maxBonds: 1,
    valenceTarget: 8,
    baseValence: 7,
    covRadius: 70,
    uffR1: 133.0,
    uffTheta0: 180.0,
    uffX1: 450.0,
    uffD1: 1.4184,
    uffZStar: 2.792,
    epsilon: 1.5,
    sigma: 198,
    reaxV: 1.0,
    reaxKover: 350.0,
    reaxCsat: 0.125,
    IP: 10.45,
    slaterExp: 1.9,
    color: '#7c3aed',
    glow: 'rgba(124,58,237,0.48)',
    config: '[Kr] 4d¹⁰ 5s² 5p⁵',
  },
};

/** @type {Record<string, { De:number, r0:number, alpha:number }>} */
export const BOND_TABLE = {
  'H-H': { De: 432, r0: 74, alpha: 1.942 },
  'C-H': { De: 411, r0: 109, alpha: 1.774 },
  'H-N': { De: 391, r0: 101, alpha: 1.948 },
  'H-O': { De: 459, r0: 96, alpha: 2.203 },
  'F-H': { De: 565, r0: 92, alpha: 2.219 },
  'H-P': { De: 322, r0: 144, alpha: 1.78 },
  'H-S': { De: 363, r0: 134, alpha: 1.814 },
  'H-Br': { De: 366, r0: 141, alpha: 1.869 },
  'H-I': { De: 297, r0: 161, alpha: 1.724 },
  'Cl-H': { De: 428, r0: 127, alpha: 1.869 },
  'C-C': { De: 346, r0: 154, alpha: 1.817 },
  'C-N': { De: 305, r0: 147, alpha: 1.89 },
  'C-O': { De: 358, r0: 143, alpha: 2.008 },
  'C-F': { De: 485, r0: 135, alpha: 2.149 },
  'C-S': { De: 272, r0: 182, alpha: 1.65 },
  'C-Cl': { De: 327, r0: 177, alpha: 1.724 },
  'C-Br': { De: 285, r0: 194, alpha: 1.68 },
  'N-N': { De: 163, r0: 145, alpha: 2.1 },
  'N-O': { De: 201, r0: 140, alpha: 2.25 },
  'O-O': { De: 498, r0: 121, alpha: 2.659 }, // O=O double bond (O₂). Peroxide O-O single bond (De=146) overridden at spawn.
  'O-O-single': { De: 146, r0: 148, alpha: 2.659 }, // peroxide — used by H₂O₂ preset directly
  'O-P': { De: 335, r0: 163, alpha: 2.9152 },
  'O-S': { De: 524.6, r0: 151, alpha: 2.1833 },
  'F-F': { De: 155, r0: 142, alpha: 3.0224 },
  'Cl-Cl': { De: 240, r0: 199, alpha: 2.009 },
  'Cl-Na': { De: 412, r0: 236.08, alpha: 0.8969 },
  'Cl-K': { De: 433, r0: 267, alpha: 0.7756 },
  'Cl-Mg': { De: 327, r0: 218, alpha: 1.2925 },
  'Cl-Ca': { De: 402.18, r0: 250, alpha: 1.0587 },
  'Br-Br': { De: 193, r0: 228, alpha: 1.9715 },
  'I-I': { De: 151, r0: 267, alpha: 1.852 },
  'Fe-O': { De: 390, r0: 162, alpha: 2.094 },
  'S-S': { De: 266, r0: 205, alpha: 1.7 },
  'P-P': { De: 201, r0: 221, alpha: 1.6 },
  'Mg-O': { De: 260.39, r0: 175, alpha: 2.0128 },
  'Ca-O': { De: 383, r0: 182, alpha: 1.7 },
};
