/**
 * Bond parameter lookup and Pauling electronegativity helpers.
 * @module data/bondHelpers
 */

import { ELEMENTS, BOND_TABLE } from '#data/elements.js';

/**
 * @param {string} elA
 * @param {string} elB
 * @returns {{ De:number, r0:number }}
 */
export function getBondParams(elA, elB) {
  const key = [elA, elB].sort().join('-');
  return BOND_TABLE[key] ?? { De: 310, r0: 135 };
}

/**
 * @param {string} elA
 * @param {string} elB
 * @returns {number}
 */
export function computePaulingIonicPercent(elA, elB) {
  const a = ELEMENTS[elA];
  const b = ELEMENTS[elB];
  if (!a || !b || a.chi === 0 || b.chi === 0) return 0;
  const dChi = Math.abs(a.chi - b.chi);
  return (1 - Math.exp(-0.25 * dChi * dChi)) * 100;
}
