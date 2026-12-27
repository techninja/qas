/**
 * Slingshot Kick_Energy and the reference energies shown next to it while
 * aiming (canvas-first-ui Req 8.3, 8.4). Pure: callers pass the Snapshot
 * mirror (`SimState.atoms`, `SimState.bonds`).
 *
 * Kick_Energy: every targeted atom gets the same Δv, so a molecule moves off
 * with one velocity and no internal stress, and the energy put in is
 * Σᵢ ½·mᵢ·v². With m in u (g/mol) and v in pm/fs (1 pm/fs = 10³ m/s),
 * 1 u·(pm/fs)² = 10⁻³ kg/mol · 10⁶ m²/s² = 1 kJ/mol, so ½·m·v² needs no
 * conversion factor. This is the energy for atoms at rest; their thermal
 * motion adds a cross term that averages to zero (the kernel's External_Work
 * reports the exact work done).
 *
 * Reference energies for a target:
 * - bonds: the kernel well depths De (kJ/mol, the Snapshot bond list, as the
 *   Morse well panel shows) of the bonds touching the target, or, for a
 *   target with no bonds, of the bonds in the scene it can hit; one value per
 *   element pair (the weakest), weakest first;
 * - barriers: Reference_Dataset barriers (`#data/referenceBarriers.js`) of
 *   reactions with the target as a reactant whose other reactants are
 *   species in the scene now, lowest first. Only a whole molecule or a free
 *   atom is a reactant; an atom kicked out of its molecule shows bonds only.
 * Formula keys and bond labels are `sandboxFieldAimFormula.js`, re-exported.
 * @module pages/sandbox/sandboxFieldAimEnergy
 */

import { REFERENCE_BARRIERS } from '#data/referenceBarriers.js';
import {
  bondLabel,
  formulaOfString,
  formulaOfSymbols,
  prettyFormula as pretty,
} from '#pages/sandbox/sandboxFieldAimFormula.js';

export { bondLabel, formulaOfString, formulaOfSymbols };

/** @typedef {{ id: number, symbol: string, mass: number }} AimAtom */
/** @typedef {{ a: number, b: number, De: number }} AimBond */
/** @typedef {{ label: string, kj: number }} BondRef */
/** @typedef {{ id: string, label: string, species: string, kj: number, kind: string }} BarrierRef */

/**
 * Kick_Energy Σᵢ ½·mᵢ·v² in kJ/mol of atoms of masses `massesU` (u) all
 * launched at `speedPmFs` (pm/fs). Non-finite or negative masses count 0.
 * @param {Iterable<number> | number} massesU  one mass or the target's masses
 * @param {number} speedPmFs
 * @returns {number}
 */
export function kickEnergyKjMol(massesU, speedPmFs) {
  const v = Number.isFinite(speedPmFs) ? speedPmFs : 0;
  let m = 0;
  for (const mi of typeof massesU === 'number' ? [massesU] : massesU)
    if (mi > 0 && Number.isFinite(mi)) m += mi;
  return 0.5 * m * v * v;
}

/** Weakest De per element pair of `bonds`, weakest first, at most `max`. */
function weakestPairs(bonds, sym, max) {
  /** @type {Map<string, number>} */
  const best = new Map();
  for (const b of bonds) {
    const [sa, sb] = [sym.get(b.a), sym.get(b.b)];
    if (!sa || !sb || !Number.isFinite(b.De)) continue;
    const label = bondLabel(sa, sb);
    if (!best.has(label) || b.De < best.get(label)) best.set(label, b.De);
  }
  return [...best]
    .map(([label, kj]) => ({ label, kj }))
    .sort((x, y) => x.kj - y.kj)
    .slice(0, max);
}

/** Formula keys of the scene's species: bond-graph components, free atoms included. */
function sceneSpecies(atoms, bonds) {
  const up = new Map(atoms.map((a) => [a.id, a.id]));
  const root = (x) => (up.get(x) === x ? x : root(up.get(x)));
  for (const b of bonds) if (up.has(b.a) && up.has(b.b)) up.set(root(b.a), root(b.b));
  /** @type {Map<number, string[]>} */
  const groups = new Map();
  for (const a of atoms) {
    const g = groups.get(root(a.id));
    if (g) g.push(a.symbol);
    else groups.set(root(a.id), [a.symbol]);
  }
  return new Set([...groups.values()].map(formulaOfSymbols));
}

/** Barriers with `formula` as a reactant and every other reactant in `species`, lowest first. */
function barriersFor(formula, species, max) {
  const out = [];
  for (const r of REFERENCE_BARRIERS) {
    const side = r.species.split('->')[0];
    const reactants = side.split('+').map((s) => formulaOfString(s));
    const i = reactants.indexOf(formula);
    if (i < 0 || !reactants.every((f, k) => k === i || species.has(f))) continue;
    out.push({
      id: r.id,
      label: pretty(side.trim()),
      species: pretty(r.species),
      kj: r.kj,
      kind: r.kind,
    });
  }
  return out.sort((x, y) => x.kj - y.kj).slice(0, max);
}

/**
 * The bond energies and reaction barriers to show next to the Kick_Energy.
 * @param {Iterable<number>} ids  targeted atom ids
 * @param {AimAtom[]} atoms  Snapshot atoms (`SimState.atoms`)
 * @param {AimBond[]} bonds  Snapshot bonds (`SimState.bonds`)
 * @param {{ max?: number }} [opts]  at most `max` of each (default 2)
 * @returns {{ bonds: BondRef[], barriers: BarrierRef[] }}
 */
export function aimReferences(ids, atoms, bonds, { max = 2 } = {}) {
  const set = new Set(ids);
  const sym = new Map(atoms.map((a) => [a.id, a.symbol]));
  const touching = bonds.filter((b) => set.has(b.a) || set.has(b.b));
  const whole = touching.every((b) => set.has(b.a) && set.has(b.b));
  const symbols = [...set].map((id) => sym.get(id)).filter(Boolean);
  return {
    bonds: weakestPairs(touching.length ? touching : bonds, sym, max),
    barriers:
      whole && symbols.length
        ? barriersFor(formulaOfSymbols(symbols), sceneSpecies(atoms, bonds), max)
        : [],
  };
}

/** kJ/mol value for display: one decimal below 100, whole numbers below 10⁵. @param {number} v */
export function formatKj(v) {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  return a < 100 ? v.toFixed(1) : a < 1e5 ? String(Math.round(v)) : v.toExponential(1);
}
