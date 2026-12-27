/**
 * Hybrid orbitals of Orbitals_Mode (canvas-first-ui Req 30.16, 30.17; design
 * §23), pure: the bond orders of the Snapshot bond graph, each atom's
 * hybridization from its coordination and bond orders, and the electrons
 * each lobe draws.
 *
 * - Bond orders (`bondOrders`). A Snapshot bond (id_a, id_b, De, r0, α) has
 *   no order, and the kernel's BO (σ plus one π term) is not in it and
 *   cannot reach 3 (its N₂ sits at 142 pm, BO ≈ 1.2). So the Lewis orders
 *   are read from the graph by valence saturation: with each atom's usual
 *   covalence (`covalence`: H 1, else V for V ≤ 4 valence s and p electrons
 *   and 8 − V above), a bond is raised while both atoms have valence left,
 *   an atom with one open bond first (then the lowest index: a Kekulé ring).
 *   N₂ → N≡N, O₂ → O=O, CO₂ → O=C=O. Resonance and dative structures are
 *   not read: O₃ is a singly bonded diradical and CO is C=O.
 * - Hybridization (`hybridization`, VSEPR): n σ bonds (the neighbours),
 *   Σ(order − 1) π bonds, the N = V − Σ order nonbonding electrons as ⌊N/2⌋
 *   lone pairs and N mod 2 radical, and the steric number SN = n + lone
 *   pairs + radical (at most 4) picks sp³ (4), sp² (3) or sp (2). H₂O, NH₃,
 *   CH₄ and HF are sp³, O₂ and the O of CO₂ sp², N₂ and the C of CO₂ sp.
 *   None for an unbonded atom, SN 1 (H, Na), over 4 neighbours, or a d
 *   valence shell (Fe): those draw their plain valence orbitals.
 * - Electrons (`lobeElectrons`, the valence-bond count): a σ bond lobe holds
 *   this atom's one electron of the shared pair, a lone pair 2, a radical
 *   lobe 1, and a π bond's p orbital 1; an unused p orbital is empty. A
 *   charge state's extra electrons fill the radical lobe, then the σ and π
 *   lobes equally (up to 2 each); missing electrons leave the radical lobe,
 *   then the σ and π lobes, then the lone pairs: O⁻ in water draws 1.5 in
 *   each O–H lobe. A noble-gas shell (`nobleShell`) draws no hybrid.
 * @module sim/splat/splatHybrid
 */
import { L_CAP, valenceShell } from '#sim/splat/slaterRules.js';

/** @typedef {{ kind: 'sp' | 'sp2' | 'sp3', sigma: number, lone: number, radical: number, pi: number }} Hybrid */
/** @typedef {{ sigma: number, lone: number, radical: number, pi: number }} LobeElectrons  per lobe */

/** @type {Record<number, Hybrid['kind']>} hybrid by steric number */
const KIND = { 2: 'sp', 3: 'sp2', 4: 'sp3' };
/** @type {(keyof LobeElectrons)[][]} the lobes a charge state's extra or missing electrons go to, in turn */
const FILL_ORDER = [['radical'], ['sigma', 'pi'], ['lone']];
/** @type {Map<number, number>} */
const VALENCE = new Map();

/**
 * Valence s and p electrons of neutral Z, or −1 when its valence shell has
 * no p to hybridize (n = 1: H, He) or holds d electrons.
 * @param {number} Z
 */
export function valenceSP(Z) {
  let v = VALENCE.get(Z);
  if (v === undefined) {
    const sh = valenceShell(Z, 0);
    const ok = sh.length > 0 && sh[0].n > 1 && sh.every((s) => s.l < 2);
    v = ok ? sh.reduce((t, s) => t + s.e, 0) : -1;
    VALENCE.set(Z, v);
  }
  return v;
}

/** Usual covalence of Z (bonds it forms): H 1, C 4, N 3, O 2, F 1, Ar 0, Fe 0. @param {number} Z */
export function covalence(Z) {
  if (Z === 1) return 1;
  const v = valenceSP(Z);
  return v < 0 ? 0 : v <= 4 ? v : 8 - v;
}

/**
 * Lewis bond orders (1–3) of a bond graph by valence saturation.
 * @param {ArrayLike<number>} Z  atomic number of each atom
 * @param {number[][]} nb  bond neighbours of each atom (each bond listed at both atoms)
 * @returns {number[][]}  the order of bond k–nb[k][i] at [k][i]
 */
export function bondOrders(Z, nb) {
  const ord = nb.map((l) => l.map(() => 1));
  const free = nb.map((l, k) => Math.max(0, covalence(Z[k]) - l.length));
  /** Bonds of atom a that can still be raised. @param {number} a */
  const open = (a) => nb[a].flatMap((b, i) => (free[b] > 0 && ord[a][i] < 3 ? [i] : []));
  /** Raise bond a–nb[a][i] by `by`. @param {number} a @param {number} i @param {number} by */
  const raise = (a, i, by) => {
    const b = nb[a][i];
    ord[a][i] += by;
    ord[b][nb[b].indexOf(a)] += by;
    free[a] -= by;
    free[b] -= by;
  };
  for (let pass = 0; pass <= 3 * nb.length; pass++) {
    let forced = false,
      pick = -1;
    for (let a = 0; a < nb.length; a++) {
      if (free[a] <= 0) continue;
      const o = open(a);
      if (o.length === 1) {
        raise(a, o[0], Math.min(free[a], free[nb[a][o[0]]], 3 - ord[a][o[0]]));
        forced = true;
      } else if (o.length > 1 && pick < 0) pick = a;
    }
    if (forced) continue;
    if (pick < 0) break;
    raise(pick, open(pick)[0], 1);
  }
  return ord;
}

/**
 * Hybridization of Z with bonds of these orders, or null (no hybrid).
 * @param {number} Z @param {number[]} orders  one per bond (rounded to 1–3)
 * @returns {Hybrid | null}
 */
export function hybridization(Z, orders) {
  const n = orders.length;
  const V = valenceSP(Z);
  if (!n || n > 4 || V < 0) return null;
  const total = orders.reduce((t, o) => t + Math.min(3, Math.max(1, Math.round(o))), 0);
  const free = Math.max(0, V - total);
  const radical = n + Math.floor(free / 2) + (free % 2) > 4 ? 0 : free % 2;
  const lone = Math.min(Math.floor(free / 2), 4 - n - radical);
  const sn = n + lone + radical;
  const kind = KIND[sn];
  return kind ? { kind, sigma: n, lone, radical, pi: Math.min(total - n, 4 - sn) } : null;
}

/**
 * Electrons per lobe of `h` for a charge state with `electrons` valence s
 * and p electrons (the module notes).
 * @param {Hybrid} h @param {number} electrons @returns {LobeElectrons}
 */
export function lobeElectrons(h, electrons) {
  const e = { sigma: 1, lone: 2, radical: 1, pi: 1 };
  let d = electrons - (h.sigma + 2 * h.lone + h.radical + h.pi);
  for (const roles of FILL_ORDER) {
    const n = roles.reduce((t, r) => t + h[r], 0);
    if (!n || Math.abs(d) < 1e-12) continue;
    const was = e[roles[0]];
    const now = Math.min(2, Math.max(0, was + d / n));
    for (const r of roles) e[r] = now;
    d -= (now - was) * n;
  }
  return e;
}

/** Whether Z in integer charge state q has a noble-gas valence shell (s² p⁶, or 1s²). @param {number} Z @param {number} q */
export function nobleShell(Z, q) {
  const sh = valenceShell(Z, q);
  return (
    sh.length > 0 && sh.every((s) => s.e === L_CAP[s.l]) && sh.some((s) => s.l === 1 || s.n === 1)
  );
}
