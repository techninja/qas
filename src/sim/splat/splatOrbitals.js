/**
 * Orbitals_Mode lobes of a bonded atom (canvas-first-ui Req 30.15–30.18;
 * design §23), pure: the hybrid of its bond orders and coordination
 * (splatHybrid.js), placed by VSEPR on its bond vectors (splatHybridFrame.js),
 * each lobe the fitted one-electron hybrid lobe (`hybridFit` lobe 0, on +z)
 * turned onto its own direction, and each π bond a p orbital turned onto its
 * π axis, weighted by the electrons the lobe holds (`lobeElectrons`).
 *
 * The fitted sp³ lobes sit at 109.47°, so the set is not turned rigidly:
 * each lobe has its own rotation (`atomFrame` of its direction), and the
 * O–H lobes of water follow its 104.5° bonds. A charge state draws its
 * lobes at its own size (the state's s subshell 1/ζ; Slater's rules give
 * the s and p of a shell one Z_eff, so the p of a π bond is the fitted p of
 * its n* at that scale too) and electron count.
 *
 *   const lobes = hybridLobes(8, { bonds: [[96, 0, 0], [-24, 93, 0]], orders: [1, 1] });
 *   lobes.h;     // { kind: 'sp3', sigma: 2, lone: 2, radical: 0, pi: 0 }
 *   lobeParts(lobes, 8, { q: -1, w: 0.8 }); // [{ mix, w, R }] per lobe, R row-major
 * @module sim/splat/splatOrbitals
 */
import { hybridFit, shapeOf, shellUnit } from '#sim/splat/orbitalFitLookup.js';
import { transformMixture } from '#sim/splat/orbitalMixture.js';
import { valenceShell } from '#sim/splat/slaterRules.js';
import { shellStats } from '#sim/splat/splatCharge.js';
import { compactMixture, packMixture } from '#sim/splat/splatCompact.js';
import { atomFrame, frameMatrix } from '#sim/splat/splatFrame.js';
import { bondOrders, hybridization, lobeElectrons } from '#sim/splat/splatHybrid.js';
import { lobeDirections } from '#sim/splat/splatHybridFrame.js';

/** @typedef {import('#sim/splat/splatCompact.js').AtomMixture} AtomMixture */
/** @typedef {import('#sim/splat/splatHybrid.js').Hybrid} Hybrid */
/** @typedef {'sigma' | 'lone' | 'radical' | 'pi'} Role */
/**
 * @typedef {object} Bonding  an atom's bonds this frame
 * @property {number[][]} bonds  vectors to the bonded partners, pm
 * @property {number[]} orders  the Lewis order of each (`bondOrders`)
 * @property {number[] | null} [ref]  a terminal atom's partner's other bond
 */
/** @typedef {{ h: Hybrid, dirs: { role: Role, R: number[] }[] }} HybridLobes */

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** @type {Map<string, AtomMixture | null>} */
const cache = new Map();

/**
 * Cached one-electron mixture (pm, on +z) of `form` (a hybrid kind: its lobe 0;
 * or 'pz') on the s subshell of Z in integer charge state q, in Lobe_Style
 * `style` (task 25.1); null when the state has no s with a p shell beside it,
 * or no such fit.
 * @param {number} Z @param {number} q @param {string} form @param {boolean} compact
 * @param {string} [style]  'faithful' (default) or 'textbook'
 */
export function lobeMixture(Z, q, form, compact, style = 'faithful') {
  const key = `${Z}|${q}|${form}|${compact ? 'c' : ''}|${style}`;
  if (cache.has(key)) return /** @type {AtomMixture | null} */ (cache.get(key));
  const s = valenceShell(Z, q).find((x) => x.l === 0 && x.nStar > 1);
  const pz = s && shapeOf(s.nStar, 'pz', style);
  const g =
    form === 'pz'
      ? s && pz && transformMixture(pz.g, I, shellUnit(s))
      : hybridFit(Z, form, q, style)?.lobes[0];
  const mix = g ? packMixture(compact ? compactMixture(g) : g) : null;
  cache.set(key, mix);
  return mix;
}

/** Row-major rotation turning +z onto the unit direction `v`. @param {number[]} v */
const onto = (v) => frameMatrix(atomFrame(/** @type {[number, number, number]} */ (v)));

/**
 * The hybrid of Z on its bonds and each lobe's role and rotation, or null
 * when no hybrid applies (the atom draws its plain valence orbitals).
 * @param {number} Z @param {Bonding} b @returns {HybridLobes | null}
 */
export function hybridLobes(Z, b) {
  const h = hybridization(Z, b.orders);
  if (!h) return null;
  const d = lobeDirections(h, b.bonds, b.ref ?? null);
  /** @param {Role} role @param {number[]} v */
  const lobe = (role, v) => ({ role, R: onto(v) });
  const dirs = [
    ...d.sigma.map((v) => lobe('sigma', v)),
    ...d.lone.map((v, i) => lobe(i < h.lone ? 'lone' : 'radical', v)),
    ...d.pi.map((v) => lobe('pi', v)),
  ];
  return { h, dirs };
}

/**
 * The parts one charge state of Z draws with these lobes: each lobe's
 * mixture, its weight (the state's weight × the lobe's electrons) and its
 * rotation; null when the state has no hybrid fit.
 * @param {HybridLobes} L @param {number} Z @param {{ q: number, w: number }} st
 * @param {boolean} [compact]  the Canvas fallback's merged lobes @param {string} [style]  Lobe_Style
 * @returns {{ mix: AtomMixture, w: number, R: number[], lobe: string }[] | null}  `lobe` names
 *   the lobe (its role and index), the same in each charge state
 */
export function lobeParts(L, Z, st, compact = false, style = 'faithful') {
  const lobe = lobeMixture(Z, st.q, L.h.kind, compact, style);
  const p = L.h.pi ? lobeMixture(Z, st.q, 'pz', compact, style) : null;
  if (!lobe || (L.h.pi && !p)) return null;
  const e = lobeElectrons(L.h, shellStats(Z, st.q).electrons);
  return L.dirs.flatMap(({ role, R }, i) => {
    const w = st.w * e[role];
    const mix = role === 'pi' ? /** @type {AtomMixture} */ (p) : lobe;
    return w > 0 ? [{ mix, w, R, lobe: `${role}${i}` }] : [];
  });
}

/**
 * Per-atom bonding of a scene (splatScene.js `sceneOf`): the Lewis orders
 * of its bond graph once, then for atom k its bond vectors, orders and, for
 * a terminal atom, its partner's other bond; null for an unbonded atom.
 * @param {ReturnType<typeof import('#sim/splat/splatScene.js').sceneOf>} sc
 * @returns {(k: number) => Bonding | null}
 */
export function sceneBonding(sc) {
  const ord = bondOrders(
    Array.from({ length: sc.n }, (_, k) => sc.el(k)?.Z ?? 0),
    sc.nb,
  );
  return (k) => {
    const ns = sc.nb[k];
    if (!ns.length) return null;
    const c = ns.length === 1 ? sc.nb[ns[0]].find((x) => x !== k) : undefined;
    const ref = c === undefined ? null : sc.delta(ns[0], c);
    return { bonds: ns.map((j) => sc.delta(k, j)), orders: ord[k], ref };
  };
}
