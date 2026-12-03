/**
 * Element view of the Orbital_Fits (pure, no DOM): an element's fitted
 * valence orbitals, hybrid lobes and Density_Mode density as Gaussian
 * mixtures in pm (`orbitalMixture.js` layout).
 *
 * `orbitalFits.js` stores each orbital shape once per n*, in lengths of
 * 1/ζ; a subshell of an element is that shape scaled by its
 * 1/ζ = n*·a₀/Z_eff from Slater's rules (`slaterRules.js`), the same
 * Z_eff and n* the Monte Carlo templates use, so any charge state whose n*
 * was fitted (all of −2 … +3 for the Element_Table) has a mixture. Each
 * orbital and hybrid lobe mixture is one electron (weights add up to 1);
 * multiply the weights by the electrons drawn in it.
 * @module sim/splat/orbitalFitLookup
 */
import { DENSITY_FITS, ORBITAL_SHAPES } from '#sim/splat/orbitalFits.js';
import { transformMixture } from '#sim/splat/orbitalMixture.js';
import { occupancy } from '#sim/splat/orbitalSampling.js';
import { A0_PM, valenceShell } from '#sim/splat/slaterRules.js';

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Hybrid kinds fitted for every element with a valence p shell. */
export const HYBRIDS = Object.freeze(['sp', 'sp2', 'sp3']);
/** Angular momentum of a stored form. @param {string} form */
const lOf = (form) => (form === 's' ? 0 : form[0] === 'p' ? 1 : 2);

/** pm per reduced length unit (1/ζ) of a subshell. @param {{ nStar: number, zeff: number }} s */
export const shellUnit = (s) => (A0_PM * s.nStar) / s.zeff;

/** Stored shape of n* and form, or null. @param {number} nStar @param {string} form */
export const shapeOf = (nStar, form) => ORBITAL_SHAPES[nStar]?.[form] ?? null;

/**
 * One-electron mixture (pm) of the real orbital `form` (s, px, py, pz, dz2,
 * dxz, dyz, dxy, dx2y2) of the valence subshell of its l, or null when the
 * valence shell of Z in state q has no such subshell.
 * @param {number} Z @param {string} form @param {number} [q]
 */
export function orbitalFit(Z, form, q = 0) {
  const s = valenceShell(Z, q).find((x) => x.l === lOf(form));
  const fit = s && shapeOf(s.nStar, form);
  return fit && !fit.lobes ? transformMixture(fit.g, I, shellUnit(s)) : null;
}

/**
 * The occupied valence orbitals of Z in state q by Hund's rule
 * (`occupancy`), each with its electrons and one-electron mixture (pm).
 * @param {number} Z @param {number} [q]
 * @returns {{ n: number, l: number, form: string, e: number, g: number[] | null }[]}
 */
export function atomOrbitals(Z, q = 0) {
  return valenceShell(Z, q).flatMap((s) =>
    occupancy(s.l, s.e).map((o) => {
      const fit = s.l < 3 ? shapeOf(s.nStar, o.form) : null;
      return {
        n: s.n,
        l: s.l,
        form: o.form,
        e: o.e,
        g: fit ? transformMixture(fit.g, I, shellUnit(s)) : null,
      };
    }),
  );
}

/**
 * Hybrid lobes of `kind` (sp, sp2, sp3) built on the valence s of Z: the
 * unit lobe directions (lobe 0 on +z) and one-electron mixtures (pm); null
 * for H, whose valence shell has no p.
 * @param {number} Z @param {string} kind @param {number} [q]
 * @returns {{ dirs: number[][], lobes: number[][] } | null}
 */
export function hybridFit(Z, kind, q = 0) {
  const s = valenceShell(Z, q).find((x) => x.l === 0 && x.nStar > 1);
  const fit = s && shapeOf(s.nStar, kind);
  if (!fit?.lobes) return null;
  const u = shellUnit(s);
  return {
    dirs: fit.dirs,
    lobes: fit.lobes.map((/** @type {{ g: number[] }} */ l) => transformMixture(l.g, I, u)),
  };
}

/**
 * Density_Mode mixture (pm) of a neutral element by symbol: concentric
 * isotropic Gaussians whose weights add up to the valence electron count.
 * @param {string} symbol @returns {number[] | null}
 */
export function densityFit(symbol) {
  const d = DENSITY_FITS[symbol];
  if (!d) return null;
  return d.w.flatMap((/** @type {number} */ w, /** @type {number} */ k) => {
    const v = d.sigma[k] ** 2;
    return [w, 0, 0, 0, v, 0, 0, v, 0, v, 1];
  });
}
