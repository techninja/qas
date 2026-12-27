/**
 * BOND_TABLE audit against the Reference_Dataset (Req 21.1, 21.2, 21.4).
 * Split from realism.js.
 * @module scripts/validate/tests/realismAudit
 */
import { loadReference } from '../reference.js';
import { BOND_TABLE } from '../../../src/data/elements.js';
import { harmonicWavenumber, isCorrectionCandidate, relError } from '../metrics.js';

/**
 * Standard atomic weights (IUPAC 2021 conventional/abridged values) in g/mol
 * for the elements of `BOND_TABLE`. `ELEMENTS.defaultMass` is the integer
 * mass number, too coarse for a frequency audit (H: 1 vs 1.008 is 0.4% in ω).
 */
export const ATOMIC_WEIGHTS = Object.freeze({
  H: 1.008,
  C: 12.011,
  N: 14.007,
  O: 15.999,
  F: 18.998,
  Na: 22.99,
  Mg: 24.305,
  P: 30.974,
  S: 32.06,
  Cl: 35.45,
  K: 39.098,
  Ca: 40.078,
  Fe: 55.845,
  Br: 79.904,
  I: 126.9,
});
/** Reference kinds that are the same quantity as the table parameter (like for like). */
export const LIKE_KINDS = Object.freeze({
  r0: Object.freeze(['r_e']),
  De: Object.freeze(['D_e']),
  omega: Object.freeze(['omega_e', 'omega_harm']),
});
/** Reference-entry suffix and `quantity` per audited table quantity. */
const SUFFIX = { r0: 'r', De: 'D', omega: 'omega' };
const QUANTITY = { r0: 'bond_length', De: 'dissociation_energy', omega: 'vibrational_frequency' };
/**
 * Reference entry for `pair` and table quantity `q`: `bond.<pair>.<suffix>`,
 * else the entry with that `pair` and `quantity` (H–O bond length is `h2o.r_oh`).
 * @param {any} doc @param {string} pair @param {'r0' | 'De' | 'omega'} q
 */
export function pairEntry(doc, pair, q) {
  const e =
    doc.entries.find((x) => x.id === `bond.${pair}.${SUFFIX[q]}`) ??
    doc.entries.find(
      (x) => x.pair === pair && x.quantity === QUANTITY[q] && typeof x.value === 'number',
    );
  if (!e)
    throw new Error(`Reference_Dataset has no ${QUANTITY[q]} entry for BOND_TABLE pair ${pair}`);
  return e;
}
/** Elements of a `BOND_TABLE` key (`'O-O-single'` → `['O', 'O']`). @param {string} pair */
export const pairElements = (pair) => pair.replace(/-single$/, '').split('-');
/**
 * One audited quantity.
 * @param {number} sim @param {any} ref - Reference entry.
 * @param {'r0' | 'De' | 'omega'} q
 */
function auditValue(sim, ref, q) {
  const comparable = LIKE_KINDS[q].includes(ref.kind);
  const exceeds = isCorrectionCandidate(sim, ref.value, ref.uncertainty);
  return {
    id: ref.id,
    sim,
    ref: ref.value,
    unc: ref.uncertainty,
    unit: ref.unit,
    kind: ref.kind,
    err: relError(sim, ref.value),
    comparable,
    exceeds,
    candidate: comparable && exceeds,
  };
}
/**
 * Audit every `BOND_TABLE` pair (Req 21.1, 21.2, 21.4). Throws, naming the
 * pair, if an element weight or a reference entry is missing.
 * @param {Record<string, { De: number, r0: number, alpha: number }>} [table]
 * @param {any} [doc] - Reference_Dataset.
 * @param {Record<string, number>} [weights]
 */
export function auditBondTable(
  table = BOND_TABLE,
  doc = loadReference(),
  weights = ATOMIC_WEIGHTS,
) {
  const pairs = Object.entries(table).map(([pair, p]) => {
    const [a, b] = pairElements(pair);
    if (!(a in weights) || !(b in weights))
      throw new Error(`BOND_TABLE pair ${pair}: no atomic weight for ${a in weights ? b : a}`);
    const sim = {
      r0: p.r0,
      De: p.De,
      omega: harmonicWavenumber(p.alpha, p.De, weights[a], weights[b]),
    };
    /** @type {Record<string, ReturnType<typeof auditValue>>} */
    const q = {};
    for (const k of /** @type {const} */ (['r0', 'De', 'omega']))
      q[k] = auditValue(sim[k], pairEntry(doc, pair, k), k);
    return { pair, alpha: p.alpha, ...q };
  });
  const flat = pairs.flatMap((p) =>
    ['r0', 'De', 'omega'].map((k) => ({ pair: p.pair, quantity: k, ...p[k] })),
  );
  return {
    pairs,
    candidates: flat.filter((x) => x.candidate),
    kindMismatch: flat.filter((x) => !x.comparable),
  };
}
