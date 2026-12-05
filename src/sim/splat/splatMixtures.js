/**
 * Per-atom Gaussian mixtures of the Splat_Renderer (pure, no DOM): the
 * Orbital_Fits (`orbitalFitLookup.js`) of one element in one integer charge
 * state and Cloud_Mode, in pm in the atom frame, built once and cached; the
 * renderer only rotates them by the atom's frame each frame
 * (splatInstances.js).
 *
 * - Density_Mode: the total valence density, concentric isotropic Gaussians.
 *   The neutral state is `densityFit(symbol)`; another charge state draws
 *   each valence subshell's spherical average, its electrons × the fitted s
 *   shape of its n* scaled by its 1/ζ. The nodeless Slater radial function
 *   is the same for every l, so that is the exact spherical average, and for
 *   the neutral main-group elements it is the same mixture `densityFit` gives.
 * - Orbitals_Mode (the default mixture set, task 21.3; Combined_Mode draws
 *   both sets in two passes, task 23.5): a bonded atom draws the hybrid
 *   lobes of its bond orders and coordination, each with its own rotation
 *   (splatOrbitals.js); an unbonded atom, or one no hybrid covers, the
 *   occupied valence orbitals by Hund's rule (`atomOrbitals`), each mixture
 *   × its electrons, in the fixed lab frame (unbonded) or the bond frame. A
 *   noble-gas shell (Ar, Na⁺, Cl⁻) draws its spherical average
 *   (`shellDensity`). `compact` (the Canvas fallback) merges each orbital's
 *   lobes per phase (splatCompact.js). The Lobe_Style `style` (task 25.1)
 *   picks the faithful or the textbook p, hybrid and d shapes.
 *
 * A partial charge is drawn as its two integer charge states (splatCharge.js
 * `chargeStates`), so the cloud's size and electrons follow the charge.
 * @module sim/splat/splatMixtures
 */
import { atomOrbitals, densityFit, shapeOf, shellUnit } from '#sim/splat/orbitalFitLookup.js';
import { GAUSS_STRIDE, transformMixture } from '#sim/splat/orbitalMixture.js';
import { valenceShell } from '#sim/splat/slaterRules.js';
import { chargeStates } from '#sim/splat/splatCharge.js';
import { compactMixture, packMixture } from '#sim/splat/splatCompact.js';
import { nobleShell } from '#sim/splat/splatHybrid.js';
import { hybridLobes, lobeParts } from '#sim/splat/splatOrbitals.js';
import { CLOUD_MODES, DEFAULT_CLOUD_MODE, mixtureModeOf } from '#sim/splat/splatCloudMode.js';

export { CLOUD_MODES, DEFAULT_CLOUD_MODE };
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** @typedef {import('#sim/splat/splatCompact.js').AtomMixture} AtomMixture */
/** @typedef {import('#sim/splat/splatOrbitals.js').Bonding} Bonding */
/**
 * @typedef {{ mix: AtomMixture, w: number, R?: number[], lobe?: string }} MixturePart  R: the
 *   part's own rotation; lobe: the hybrid lobe it draws (the same in each charge state)
 */

/** Mixture `g` with every weight × `e`. @param {ArrayLike<number>} g @param {number} e */
const weighted = (g, e) => Array.from(g, (v, i) => (i % GAUSS_STRIDE === 0 ? v * e : v));

/**
 * Spherically averaged valence density (pm) of Z in integer charge state q:
 * per valence subshell its electrons × the s shape of its n* scaled by its
 * 1/ζ (subshells of one n* and Z_eff share one shape).
 * @param {number} Z @param {number} q @returns {number[]}
 */
export function shellDensity(Z, q) {
  /** @type {Map<number, number>} electrons by 1/ζ */
  const byUnit = new Map();
  const nStar = new Map();
  for (const s of valenceShell(Z, q)) {
    const u = shellUnit(s);
    byUnit.set(u, (byUnit.get(u) ?? 0) + s.e);
    nStar.set(u, s.nStar);
  }
  return [...byUnit].flatMap(([u, e]) => {
    const s = shapeOf(/** @type {number} */ (nStar.get(u)), 's');
    return s ? weighted(transformMixture(s.g, I, u), e) : [];
  });
}

/** Density_Mode mixture (pm) of Z in integer charge state q. @param {number} Z @param {string} symbol @param {number} q */
const densityMixture = (Z, symbol, q) => (q === 0 && densityFit(symbol)) || shellDensity(Z, q);

/**
 * Orbitals_Mode mixture (pm) of Z in integer charge state q, without hybrids,
 * and the orbital each Gaussian draws (`2px`, …; `shell` for a noble shell).
 * @param {number} Z @param {number} q @param {boolean} compact  lobes merged per phase
 * @param {string} style  Lobe_Style
 * @returns {{ flat: number[], keys: string[] }}
 */
function orbitalsMixture(Z, q, compact, style) {
  if (nobleShell(Z, q)) {
    const flat = shellDensity(Z, q);
    return { flat, keys: Array(flat.length / GAUSS_STRIDE).fill('shell') };
  }
  /** @type {number[]} */ const flat = [];
  /** @type {string[]} */ const keys = [];
  for (const o of atomOrbitals(Z, q, style)) {
    if (!o.g) continue;
    const g = weighted(compact ? compactMixture(o.g) : o.g, o.e);
    flat.push(...g);
    for (let i = 0; i < g.length; i += GAUSS_STRIDE) keys.push(`${o.n}${o.form}`);
  }
  return { flat, keys };
}

/** @type {Map<string, AtomMixture>} */
const cache = new Map();

/**
 * Cached atom-frame mixture of Z (`symbol`) in integer charge state q and
 * Cloud_Mode `mode` (Orbitals_Mode without hybrids, in Lobe_Style `style`),
 * `compact` for the Canvas fallback; empty when the state draws no electrons (H⁺).
 * @param {number} Z @param {string} symbol @param {number} q @param {string} mode
 * @param {boolean} [compact] @param {string} [style] @returns {AtomMixture}
 */
export function stateMixture(Z, symbol, q, mode, compact = false, style = 'faithful') {
  const m = mixtureModeOf(mode);
  const c = compact && m === 'orbitals';
  const t = m === 'orbitals' && style === 'textbook' ? 'textbook' : '';
  const key = `${m}|${Z}|${q}|${c ? 'c' : ''}${t}`;
  let mix = cache.get(key);
  if (!mix) {
    const orb = m === 'orbitals' ? orbitalsMixture(Z, q, c, t || 'faithful') : null;
    mix = orb ? packMixture(orb.flat, orb.keys) : packMixture(densityMixture(Z, symbol, q));
    cache.set(key, mix);
  }
  return mix;
}

/**
 * The Gaussians one atom draws in a Cloud_Mode: per charge state of its
 * partial charge the cached mixtures and their weights, each turned into
 * the world by its own rotation `R` (a hybrid lobe) or else by `frame`.
 * In Orbitals_Mode a bonded atom (`bonding`) draws the hybrid lobes of its
 * bond orders and coordination (splatOrbitals.js) wherever one applies.
 * @param {{ Z: number, symbol: string, q: number }} atom
 * @param {string} mode @param {number[][]} frame  `atomFrame` (splatFrame.js)
 * @param {boolean} [compact]  the Canvas fallback's merged lobes
 * @param {Bonding | null} [bonding]  the atom's bonds this frame (splatOrbitals.js `sceneBonding`)
 * @param {string} [style]  Lobe_Style of the Orbitals_Mode lobes
 * @returns {{ frame: number[][], parts: MixturePart[], extent: number }}
 */
export function buildAtomMixture(atom, mode, frame, compact = false, bonding = null, style) {
  const m = mixtureModeOf(mode);
  const lobes = m === 'orbitals' && bonding?.bonds.length ? hybridLobes(atom.Z, bonding) : null;
  /** @type {MixturePart[]} */
  const parts = chargeStates(atom.q, atom.Z).flatMap((st) => {
    const hybrid =
      lobes && !nobleShell(atom.Z, st.q) ? lobeParts(lobes, atom.Z, st, compact, style) : null;
    return hybrid ?? [{ mix: stateMixture(atom.Z, atom.symbol, st.q, m, compact, style), w: st.w }];
  });
  const drawn = parts.filter((p) => p.mix.n > 0 && p.w > 0);
  return {
    frame,
    parts: drawn,
    extent: Math.max(0, ...drawn.map((p) => p.mix.extent)),
  };
}
