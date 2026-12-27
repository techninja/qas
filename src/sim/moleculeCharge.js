/**
 * Molecule net charge and Dipole_Moment from snapshot atoms and reported
 * bonds, computed as the CLI `molecules::dipoles()` does (task 5.22): each
 * connected component of the reported-bond graph is unwrapped along its
 * bonds by minimum-image steps, then μ = Σ qᵢ (rᵢ − r̄) with r̄ the geometric
 * centre of the unwrapped molecule and |μ| converted from e·pm to debye.
 * Pure: no DOM, no kernel calls (Req 9.4, 9.7).
 * @module sim/moleculeCharge
 */

/** e·pm per debye (the constant of `molecules.rs` and `metricsDipole.js`). */
export const E_PM_PER_DEBYE = 20.819434;

/**
 * @typedef {{ id: number, x: number, y: number, z?: number, qPartial?: number, charge?: number }} ChargeAtom
 * @typedef {{ a: number, b: number }} ChargeBond
 * @typedef {{ ids: number[], q: number, dipoleD: number }} MolCharge
 */

/** Minimum-image component; no wrap along an axis of size ≤ 0 (`types.rs::mic`). */
const wrap = (d, L) => (L > 0 ? d - L * Math.round(d / L) : d);

/** Partial charge of an atom: the snapshot value, else the scene charge. @param {ChargeAtom} a */
const qOf = (a) => (Number.isFinite(a.qPartial) ? a.qPartial : (a.charge ?? 0));

/** Adjacency map id → neighbour ids over bonds whose ends both exist. */
function adjacency(byId, bonds) {
  const adj = new Map();
  for (const id of byId.keys()) adj.set(id, []);
  for (const { a, b } of bonds) {
    if (!adj.has(a) || !adj.has(b)) continue;
    adj.get(a).push(b);
    adj.get(b).push(a);
  }
  return adj;
}

/**
 * Net charge and |μ| of the molecule that contains `start`.
 * @param {number} start  Atom id.
 * @param {Map<number, ChargeAtom>} byId
 * @param {Map<number, number[]>} adj
 * @param {number[]} box  [W, H, D] in pm.
 * @param {Set<number>} [seen]  Marks visited ids (shared across components).
 * @returns {MolCharge}
 */
function component(start, byId, adj, box, seen = new Set()) {
  const s = byId.get(start);
  const un = [[start, [s.x, s.y, s.z ?? 0]]];
  seen.add(start);
  for (let k = 0; k < un.length; k++) {
    const [id, base] = un[k];
    const p = byId.get(id);
    for (const n of adj.get(id) ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      const r = byId.get(n);
      const d = [r.x - p.x, r.y - p.y, (r.z ?? 0) - (p.z ?? 0)].map((v, i) => wrap(v, box[i]));
      un.push([n, [base[0] + d[0], base[1] + d[1], base[2] + d[2]]]);
    }
  }
  const c = [0, 0, 0];
  for (const [, r] of un) for (let d = 0; d < 3; d++) c[d] += r[d] / un.length;
  const mu = [0, 0, 0];
  let q = 0;
  for (const [id, r] of un) {
    const qi = qOf(byId.get(id));
    q += qi;
    for (let d = 0; d < 3; d++) mu[d] += qi * (r[d] - c[d]);
  }
  const ids = un.map(([id]) => id).sort((a, b) => a - b);
  return { ids, q, dipoleD: Math.hypot(mu[0], mu[1], mu[2]) / E_PM_PER_DEBYE };
}

/**
 * Charge and dipole of the molecule containing atom `id`, or null when the
 * atom is not in `atoms`.
 * @param {number} id @param {ChargeAtom[]} atoms @param {ChargeBond[]} bonds @param {number[]} box
 * @returns {MolCharge|null}
 */
export function moleculeChargeOf(id, atoms, bonds, box) {
  const byId = new Map(atoms.map((a) => [a.id, a]));
  if (!byId.has(id)) return null;
  return component(id, byId, adjacency(byId, bonds), box);
}

/**
 * Every molecule (lone atoms included) in order of its lowest atom id,
 * as the CLI `--molecules` dipole lines (which use the lowest slot).
 * @param {ChargeAtom[]} atoms @param {ChargeBond[]} bonds @param {number[]} box
 * @returns {MolCharge[]}
 */
export function moleculeCharges(atoms, bonds, box) {
  const byId = new Map(atoms.map((a) => [a.id, a]));
  const adj = adjacency(byId, bonds);
  const seen = new Set();
  const out = [];
  for (const id of [...byId.keys()].sort((a, b) => a - b)) {
    if (!seen.has(id)) out.push(component(id, byId, adj, box, seen));
  }
  return out;
}
