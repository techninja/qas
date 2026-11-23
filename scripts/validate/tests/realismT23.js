/**
 * T23 water geometry check (split from realism.js; see it for the rule).
 * @module scripts/validate/tests/realismT23
 */
import { loadReference } from '../reference.js';
import { bondAngles, bondLengths, isCorrectionCandidate, relError, stats } from '../metrics.js';

/** @typedef {Record<string, any>} Row */

export const T23_SCENE = 'water_cluster';
export const T23_FRAMES = 500;
export const T23_BATH_K = 298;
/** `water_cluster` periodic box [W, H, D] in pm (`wasm-kernel/src/scenes.rs`). */
export const WATER_CLUSTER_BOX = Object.freeze([2000, 1200, 600]);
/** @param {any} doc @param {string} id */
export const entry = (doc, id) => {
  const e = doc.entries.find((x) => x.id === id);
  if (!e) throw new Error(`Reference_Dataset has no entry ${id}`);
  return e;
};
/**
 * T23 check on the rows of block `run`.
 * @param {Row[]} rows @param {any} [doc] - Reference_Dataset (default: loaded from disk).
 */
export function checkT23(rows, doc = loadReference()) {
  const rOH = entry(doc, 'h2o.r_oh'),
    th = entry(doc, 'h2o.theta_hoh');
  const expected = {
    r_oh_pm: `${rOH.value}±${rOH.uncertainty} (err<=unc+5%)`,
    theta_hoh_deg: `${th.value}±${th.uncertainty} (err<=unc+5%)`,
  };
  const row = rows.find((r) => r.block === 'run');
  if (!row) return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  if (Number(row.overflow) > 0)
    return {
      pass: false,
      metrics: { overflow: row.overflow },
      expected,
      detail: `buffer overflow reported (${row.overflow})`,
    };
  const atoms = row.atoms?.final,
    bonds = row.bond_list;
  if (!atoms || !bonds)
    return { pass: false, metrics: {}, expected, detail: 'row has no atoms/bond_list detail' };
  const len = stats(bondLengths(atoms, bonds, 'H', 'O', WATER_CLUSTER_BOX));
  const ang = stats(bondAngles(atoms, bonds, 'O', 'H', WATER_CLUSTER_BOX));
  if (len.mean === null || ang.mean === null)
    return {
      pass: false,
      metrics: { n_oh: len.n, n_hoh: ang.n },
      expected,
      detail: 'no O–H bonds or H–O–H angles at the final frame',
    };
  const errR = relError(len.mean, rOH.value),
    errT = relError(ang.mean, th.value);
  const pass =
    !isCorrectionCandidate(len.mean, rOH.value, rOH.uncertainty) &&
    !isCorrectionCandidate(ang.mean, th.value, th.uncertainty);
  return {
    pass,
    metrics: {
      r_oh_pm: len.mean,
      r_oh_err: errR,
      theta_hoh_deg: ang.mean,
      theta_err: errT,
      n_oh: len.n,
      n_hoh: ang.n,
    },
    expected,
  };
}
