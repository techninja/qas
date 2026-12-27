/**
 * Per-frame list of the drawn Orbitals_Mode lobes (canvas-first-ui task
 * 23.4, Req 31.17, 31.19; design §24). `buildLobeInstances` fills one entry
 * per lobe that drew a part this frame, so both paths (WebGPU and the Canvas
 * fallback) list the same lobes; the Splat_Renderer publishes the list it
 * drew (`publishLobes`, splatRenderer.js), an empty one in Density_Mode.
 *
 * An entry: the lobe's atom, key, kind and label, its screen anchor (the
 * moment centre of its + part, else its − part), the nucleus on screen, the
 * px per pm there, and the anchor's depth offset (pm, + toward the viewer).
 * A lobe anchored on its nucleus (an s orbital, a shell, a lobe seen end on)
 * is `centred`: its anchor moves to the upper left of its cloud and it has
 * no axis to hint. #simCanvas draws before the clouds in a page frame
 * (sandboxOrbitals.js `frame`), so the overlay reads the previous frame's
 * list and re-anchors it on the current nucleus (rendererLobeHints.js).
 *
 * Kinds by lobe key (splatOrbitals.js `lobeParts`, splatMixtures.js):
 * `sigmaN` "σ O–H" (the partner from the bond list), `loneN` "lone pair",
 * `radicalN` "radical", `piN` "π", a plain valence orbital (`2px` "2p",
 * `1s` "1s") and `shell`, a noble-gas shell ("closed shell").
 * @module sim/splat/splatLobeList
 */
import { splatElementOfZ } from '#sim/splat/splatElements.js';

/**
 * Floats per entry: 0 atom id, 1 partner id (−1: none), 2 Z, 3 partner Z, 4–5 anchor (px),
 * 6–7 nucleus (px), 8 px per pm at the nucleus, 9 anchor depth − nucleus depth (pm), 10 keep
 * (1 − slab dim), 11 centred (1) or not (0).
 */
export const LOBE_ENTRY_FLOATS = 12;
const F = LOBE_ENTRY_FLOATS;
/** An anchor within this many px of the nucleus, or 0.15 of its part's σ, is centred. */
export const CENTRED_PX = 3;
/** Symbol of atomic number z, '' for none (any Z 1–118, task 11.10). @param {number} z */
const symbolOfZ = (z) => splatElementOfZ(z)?.symbol ?? '';

/** @typedef {'sigma' | 'lone' | 'radical' | 'pi' | 'orbital' | 'shell' | 'other'} LobeKind */
/** @typedef {{ f: Float64Array, keys: string[], n: number }} LobeList */
/**
 * @typedef {object} DrawnLobe  ids (partner −1 and symbol '' for none), key (`sigma0`, `2px`,
 *   …), kind, label, anchor x, y and nucleus nx, ny (px), px per pm k, depth offset dz (pm),
 *   keep, centred, and nodal (a p orbital: a nodal plane through the nucleus)
 * @property {number} atomId @property {number} partnerId
 * @property {string} symbol @property {string} partner @property {string} key
 * @property {LobeKind} kind @property {string} label
 * @property {number} x @property {number} y @property {number} nx @property {number} ny
 * @property {number} k @property {number} dz @property {number} keep
 * @property {boolean} centred @property {boolean} nodal
 */

/** @returns {LobeList} */
export const newLobeList = () => ({ f: new Float64Array(32 * F), keys: [], n: 0 });
/** Empty `list` for a new frame. @param {LobeList} list */
export function resetLobeList(list) {
  [list.n, list.keys.length] = [0, 0];
  return list;
}

/** Kind of a lobe key. @param {string} key @returns {LobeKind} */
export function lobeKind(key) {
  if (key === 'shell') return 'shell';
  const m = /^(sigma|lone|radical|pi)\d+$/.exec(key);
  if (m) return /** @type {LobeKind} */ (m[1]);
  return /^\d+[spdf]/.test(key) ? 'orbital' : 'other';
}

/**
 * Descriptive label of a lobe.
 * @param {LobeKind} kind @param {string} key @param {string} symbol @param {string} partner
 */
export function lobeText(kind, key, symbol, partner) {
  if (kind === 'sigma') return partner ? `σ ${symbol}–${partner}` : 'σ';
  if (kind === 'lone') return 'lone pair';
  if (kind === 'radical') return 'radical';
  if (kind === 'pi') return 'π';
  if (kind === 'shell') return 'closed shell';
  return kind === 'orbital' ? (/^\d+[spdf]/.exec(key)?.[0] ?? key) : key;
}

/** Whether a lobe has a nodal plane through its nucleus (a π or plain p orbital). @param {LobeKind} kind @param {string} key */
export const hasNodalPlane = (kind, key) =>
  kind === 'pi' || (kind === 'orbital' && /^\d+p/.test(key));

/**
 * Append lobe `key` of scene atom `k` (splatScene.js `sceneOf`), anchored on its part moments
 * `m` (px; depth pm), with its nucleus `j` (screen px and px per pm) at depth `z` pm.
 * @param {LobeList} list @param {ReturnType<typeof import('#sim/splat/splatScene.js').sceneOf>} sc
 * @param {number} k @param {string} key
 * @param {{ sx: number, sy: number, z: number, xx: number, yy: number }} m
 * @param {{ sx: number, sy: number, k: number }} j @param {number} z @param {number} keep
 */
export function pushLobe(list, sc, k, key, m, j, z, keep) {
  if (list.f.length < (list.n + 1) * F) {
    const g = new Float64Array(2 * list.f.length);
    g.set(list.f);
    list.f = g;
  }
  const i = key.startsWith('sigma') ? Number(key.slice(5)) : -1;
  const p = i >= 0 ? sc.nb[k][i] : undefined;
  const sig = Math.sqrt(Math.max(0, (m.xx + m.yy) / 2));
  const centred = Math.hypot(m.sx - j.sx, m.sy - j.sy) < Math.max(CENTRED_PX, 0.15 * sig);
  const f = list.f,
    o = list.n * F;
  f[o] = sc.id(k);
  f[o + 1] = p === undefined ? -1 : sc.id(p);
  f[o + 2] = sc.el(k)?.Z ?? 0;
  f[o + 3] = p === undefined ? 0 : (sc.el(p)?.Z ?? 0);
  f[o + 4] = centred ? j.sx - 0.5 * sig : m.sx;
  f[o + 5] = centred ? j.sy - 0.5 * sig : m.sy;
  f[o + 6] = j.sx;
  f[o + 7] = j.sy;
  f[o + 8] = j.k;
  f[o + 9] = m.z - z;
  f[o + 10] = keep;
  f[o + 11] = centred ? 1 : 0;
  list.keys[list.n++] = key;
}

/**
 * The entries of `list` (of atom `atomId` only, when given).
 * @param {LobeList | null} list @param {number | null} [atomId] @returns {DrawnLobe[]}
 */
export function lobeEntries(list, atomId = null) {
  /** @type {DrawnLobe[]} */
  const out = [];
  for (let e = 0; list && e < list.n; e++) {
    const o = e * F,
      f = list.f;
    if (atomId !== null && f[o] !== atomId) continue;
    const key = list.keys[e],
      kind = lobeKind(key);
    const [symbol, partner] = [symbolOfZ(f[o + 2]), symbolOfZ(f[o + 3])];
    out.push({
      ...{ atomId: f[o], partnerId: f[o + 1], symbol, partner, key, kind },
      ...{ label: lobeText(kind, key, symbol, partner), x: f[o + 4], y: f[o + 5] },
      ...{ nx: f[o + 6], ny: f[o + 7], k: f[o + 8], dz: f[o + 9], keep: f[o + 10] },
      ...{ centred: f[o + 11] === 1, nodal: hasNodalPlane(kind, key) },
    });
  }
  return out;
}

/** @type {LobeList | null} */
let shown = null;
/** Publish the list of the lobes just drawn (null: none, Density_Mode). @param {LobeList | null} list */
export const publishLobes = (list) => void (shown = list);
/** The last published list, as it is (the overlay reads its floats). */
export const shownLobes = () => shown;
/** The last drawn lobes (of atom `atomId` only, when given). @param {number | null} [atomId] */
export const drawnLobes = (atomId = null) => lobeEntries(shown, atomId);
