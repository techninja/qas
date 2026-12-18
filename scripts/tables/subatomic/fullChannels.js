/**
 * Which Full_Tier rows the Decay_Engine cannot decay (subatomic-expansion
 * task 13.7, Req 43.4; design Components 4 and 25): a row with a half-life
 * (λ > 0) whose every NUBASE2020 item is unmodelled or has no positive
 * Q-value, so `decay_modes::modelled_weight` is 0 and the kernel's
 * `decay::is_decaying` is false. ²⁸²Cn is one (fission ~100 %, α `?`); there
 * are 63. The Nuclide_Page_Data carries the answer as its `NO_CHANNEL` bit,
 * so the Inspector can say "fission is not modelled, so this atom will not
 * decay here" without the masses. `wasm-kernel/tests/superheavy_chain.rs`
 * checks the bit against the kernel for every row.
 *
 * The rule is `decay_modes::full_channels` read for its total weight with
 * no β cache (the `NoRows` path):
 * - a `?` item weighs 0 when the entry has a measured item, else 1;
 * - fission (`SF`, `B-SF`, `B+SF`), double β and cluster emission drop out
 *   (OD9), and so does an item whose Q from the AME2020 masses is missing or
 *   not positive (`full::q_kev`, the same f64 operations);
 * - a β item keeps its weight less its β-delayed items; a `B+` that totals
 *   listed `e+` and `EC` parts adds only what they leave; a split `B+` goes
 *   all to capture; a channel that would take Z below 1 drops out.
 * A row with a Detailed_Tier entry decays by that entry's modes, every one
 * modelled, so it is marked only when it has none (¹²⁸Te). Pure.
 * @module scripts/tables/subatomic/fullChannels
 */
import { ALIAS, KINDS } from './fullKinds.js';
import { rowHalfLife } from './emitFullBin.js';
import { branchFraction } from './fullLayout.js';

/** u c² in keV, the kernel's `nuclides_full::U_KEV`. */
const U_KEV = 931494.10242;
/** 2 m_e c² in keV, the kernel's `beta_spectrum::TWO_ME_KEV`. */
const TWO_ME_KEV = 2 * 510.99895;
/** The kinds OD9 leaves unmodelled; any other key that is not a kind is a cluster. */
const UNMODELLED = new Set(['SF', 'B-SF', 'B+SF', '2B-', '2B+']);
/** (Z, A) of each emitted light atom (`nuclides_full::EMITTED`); electrons are in the atomic masses. */
const LIGHT = /** @type {Record<string, [number, number]>} */ ({
  ...{ n: [0, 1], p: [1, 1], d: [1, 2] },
  ...{ t: [1, 3], h: [2, 3], a: [2, 4] },
});
const delayedMinus = (/** @type {number} */ code) => code >= 18 && code <= 26;
const delayedPlus = (/** @type {number} */ code) => code >= 27 && code <= 32;

/**
 * A function giving the kernel's Q (keV) of mode `m` of row `r`, or null.
 * @param {any[][]} rows  the Full_Tier JSON rows
 */
export function qOf(rows) {
  const ground = new Map(rows.filter((r) => r[2] === 0).map((r) => [`${r[0]}-${r[1]}`, r[5]]));
  const mass = (/** @type {number} */ z, /** @type {number} */ a) =>
    z < 0 || a < z ? undefined : ground.get(`${z}-${a - z}`);
  return (/** @type {any[]} */ r, /** @type {any[]} */ m) => {
    const k = KINDS.get(ALIAS[m[0]] ?? m[0]);
    if (!k || k.dz === null || k.da === null) return null;
    let rest = mass(r[0] + k.dz, r[0] + r[1] + k.da);
    for (const e of k.emitted) {
      if (!LIGHT[e]) continue;
      const w = mass(...LIGHT[e]);
      rest = rest === undefined || w === undefined ? undefined : rest + w;
    }
    return rest === undefined ? null : (r[5] - rest) * U_KEV;
  };
}

/**
 * The modelled weight of a Full_Tier-only row (the kernel's `modelled_weight`).
 * @param {any[]} r @param {(r: any[], m: any[]) => number | null} q
 */
export const modelledWeight = (r, q) => itemWeights(r, q).reduce((s, w) => s + w, 0);
/**
 * The channel weight each item of row `r` makes, in item order (task 15.4's Inspector check).
 * @param {any[]} r @param {(r: any[], m: any[]) => number | null} q @returns {number[]}
 */
export function itemWeights(r, q) {
  const modes = /** @type {any[][]} */ (r[9]);
  const z = r[0];
  const unknown = (/** @type {any[]} */ m) => m[1] === '?';
  const equal = modes.length > 0 && modes.every(unknown);
  const w = (/** @type {any[]} */ m) =>
    unknown(m) ? (equal ? 1 : 0) : Math.fround(branchFraction(m[1]));
  const code = (/** @type {any[]} */ m) => KINDS.get(ALIAS[m[0]] ?? m[0])?.code ?? 35;
  const carve = (/** @type {(c: number) => boolean} */ p) =>
    equal ? 0 : modes.filter((m) => p(code(m))).reduce((s, m) => s + w(m), 0);
  const [subMinus, subPlus] = [carve(delayedMinus), carve(delayedPlus)];
  const listed = (/** @type {string} */ key) => modes.find((m) => m[0] === key);
  const parts = Boolean(listed('e+') || listed('EC'));
  const total = parts ? modes.find((m) => (ALIAS[m[0]] ?? m[0]) === 'B+') : undefined;
  const sTotal = !total ? 1 : w(total) > 0 ? Math.max(0, 1 - subPlus / w(total)) : 0;
  const out = modes.map(() => 0);
  let i = -1;
  /** Add a channel of item `i` of weight `wt` whose steps change Z by `dzs`, if Z stays ≥ 1. */
  const push = (/** @type {number} */ wt, /** @type {number[]} */ dzs) => {
    let zz = z;
    for (const d of dzs) if ((zz += d) < 1) return;
    if (wt > 0) out[i] += wt;
  };
  for (const m of modes) {
    i++;
    const key = ALIAS[m[0]] ?? m[0];
    const kind = KINDS.get(key);
    if (!kind || key === 'cluster' || UNMODELLED.has(key)) continue;
    const qk = q(r, m);
    if (!(qk !== null && qk > 0)) continue;
    const wm = w(m);
    const c = kind.code;
    if (key === 'B-') push(Math.max(0, wm - subMinus), [1]);
    else if (key === 'B+' && m === total) {
      const [ep, ec] = [listed('e+'), listed('EC')];
      // β⁺ needs Q_EC above 2m_ec², as `positron` does.
      if (!ep && qk - TWO_ME_KEV > 0) push(Math.max(0, wm - (ec ? w(ec) : 0)) * sTotal, [-1]);
      else if (ep && !ec) push(Math.max(0, wm - w(ep)) * sTotal, [-1]);
    } else if (key === 'B+') push(Math.max(0, wm - subPlus), [-1]);
    else if (key === 'EC') push(wm * (total ? sTotal : 1), [-1]);
    else if (key === 'e+') {
      if (qk - TWO_ME_KEV > 0) push(wm * (total ? sTotal : 1), [-1]);
    } else if (delayedMinus(c)) push(wm, [1, /** @type {number} */ (kind.dz) - 1]);
    else if (delayedPlus(c)) push(wm, [-1, /** @type {number} */ (kind.dz) + 1]);
    else push(wm, [/** @type {number} */ (kind.dz)]);
  }
  return out;
}

/**
 * Indices of the rows with a half-life and no modelled channel. A row with
 * a Detailed_Tier entry is read from that entry, as the kernel does: its
 * half-life and its modes, every one modelled, so only an entry with none
 * (¹²⁸Te, 2β⁻ only) is marked.
 * @param {any} doc  parsed `reference/nuclides.full.v1.json`
 * @param {any} detailed  parsed `reference/nuclides.subatomic.v1.json`
 * @returns {Set<number>}
 */
export function noChannelRows(doc, detailed) {
  const rows = /** @type {any[][]} */ (doc.nuclides);
  const byId = new Map(detailed.nuclides.map((/** @type {any} */ e) => [e.id, e]));
  const q = qOf(rows);
  const out = new Set();
  rows.forEach((r, k) => {
    const e = r[10] === null ? null : byId.get(r[10]);
    if (r[10] !== null && !e) throw new Error(`${r[3]}: no Detailed_Tier entry ${r[10]}`);
    const t = e ? (e.stable ? Infinity : e.half_life_s) : Math.fround(rowHalfLife(r));
    if (!(t > 0) || !Number.isFinite(t)) return;
    const w = e
      ? e.modes.reduce(
          (/** @type {number} */ s, /** @type {any} */ m) => s + Math.max(0, m.branch),
          0,
        )
      : modelledWeight(r, q);
    if (!(w > 0)) out.add(k);
  });
  return out;
}
