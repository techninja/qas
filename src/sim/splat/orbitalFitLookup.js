/**
 * Element view of the Orbital_Fits (pure, no DOM): an element's fitted
 * valence orbitals, hybrid lobes and Density_Mode density as Gaussian
 * mixtures in pm (`orbitalMixture.js` layout).
 *
 * `orbitalFits.js` stores each orbital shape once per n*, in lengths of
 * 1/ζ; a subshell of an element is that shape scaled by its
 * 1/ζ = n*·a₀/Z_eff from Slater's rules (`slaterRules.js`), the same
 * Z_eff and n* the Monte Carlo templates use, so any charge state whose n*
 * was fitted has a mixture. The extension (`orbitalFitsExt.js`, subatomic
 * task 11.9) adds the 4d, 5d and n* = 4.2 shapes and He–Ne's Density_Mode
 * fits, read only where `orbitalFits.js` has none, so every Z 1–118 has
 * one (task 11.10); an f subshell draws the s shape of its n*, its exact
 * spherical average (the nodeless radial part is the same for every l). Each
 * orbital and hybrid lobe mixture is one electron (weights add up to 1);
 * multiply the weights by the electrons drawn in it. The Lobe_Style
 * 'textbook' (task 25.1) takes the p, hybrid and d shapes from the second
 * fit set (`orbitalTextbookFits.js`, lengths in ⟨r⟩), so a textbook lobe
 * is sized by its subshell's ⟨r⟩.
 * @module sim/splat/orbitalFitLookup
 */
import { DENSITY_FITS, ORBITAL_SHAPES } from '#sim/splat/orbitalFits.js';
import { DENSITY_FITS_EXT, ORBITAL_SHAPES_EXT } from '#sim/splat/orbitalFitsExt.js';
import { TEXTBOOK_SHAPES } from '#sim/splat/orbitalTextbookFits.js';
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

/** @type {Map<string, any>} */
const textbook = new Map();
/**
 * The Textbook_Lobe shape (task 25.1) of a p, hybrid or d form at the scale of n* (1/ζ): its
 * lengths in ⟨r⟩ × ⟨r⟩ in 1/ζ, (2n* + 1)/2; null for an s, which has none.
 * @param {number} nStar @param {string} form
 */
function textbookShape(nStar, form) {
  const t = TEXTBOOK_SHAPES[/** @type {keyof typeof TEXTBOOK_SHAPES} */ (form)];
  const key = `${nStar}|${form}`;
  if (!t || textbook.has(key)) return t ? textbook.get(key) : null;
  const of = (/** @type {{ error: number, g: number[] }} */ f) => ({
    error: f.error,
    g: transformMixture(f.g, I, nStar + 0.5),
  });
  const s = 'lobes' in t ? { dirs: t.dirs, lobes: t.lobes.map(of) } : of(t);
  textbook.set(key, s);
  return s;
}

/** @type {Record<number, Record<string, any>>} */
const EXT = ORBITAL_SHAPES_EXT;
/**
 * Stored shape of n* and form (`ORBITAL_SHAPES`, else `ORBITAL_SHAPES_EXT`), or null; Lobe_Style
 * `style` 'textbook' gives the textbook shape of a p, hybrid or d form (an s keeps its faithful fit).
 * @param {number} nStar @param {string} form @param {string} [style]
 */
export const shapeOf = (nStar, form, style = 'faithful') =>
  (style === 'textbook' && textbookShape(nStar, form)) ||
  (ORBITAL_SHAPES[nStar]?.[form] ?? EXT[nStar]?.[form] ?? null);

/**
 * One-electron mixture (pm) of the real orbital `form` (s, px, py, pz, dz2,
 * dxz, dyz, dxy, dx2y2) of the valence subshell of its l, or null when the
 * valence shell of Z in state q has no such subshell.
 * @param {number} Z @param {string} form @param {number} [q] @param {string} [style]  Lobe_Style
 */
export function orbitalFit(Z, form, q = 0, style = 'faithful') {
  const s = valenceShell(Z, q).find((x) => x.l === lOf(form));
  const fit = s && shapeOf(s.nStar, form, style);
  return fit && !fit.lobes ? transformMixture(fit.g, I, shellUnit(s)) : null;
}

/**
 * The occupied valence orbitals of Z in state q by Hund's rule
 * (`occupancy`), each with its electrons and one-electron mixture (pm). An
 * f subshell is one orbital of form 'f', all its electrons in the s shape
 * of its n* (spherically averaged, as `orbitalSampling.js` samples it).
 * @param {number} Z @param {number} [q] @param {string} [style]  Lobe_Style
 * @returns {{ n: number, l: number, form: string, e: number, g: number[] | null }[]}
 */
export function atomOrbitals(Z, q = 0, style = 'faithful') {
  return valenceShell(Z, q).flatMap((s) =>
    occupancy(s.l, s.e).map((o) => {
      const fit = shapeOf(s.nStar, s.l < 3 ? o.form : 's', style);
      return {
        n: s.n,
        l: s.l,
        form: s.l < 3 ? o.form : 'f',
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
 * @param {number} Z @param {string} kind @param {number} [q] @param {string} [style]  Lobe_Style
 * @returns {{ dirs: number[][], lobes: number[][] } | null}
 */
export function hybridFit(Z, kind, q = 0, style = 'faithful') {
  const s = valenceShell(Z, q).find((x) => x.l === 0 && x.nStar > 1);
  const fit = s && shapeOf(s.nStar, kind, style);
  if (!fit?.lobes) return null;
  const u = shellUnit(s);
  return {
    dirs: fit.dirs,
    lobes: fit.lobes.map((/** @type {{ g: number[] }} */ l) => transformMixture(l.g, I, u)),
  };
}

/**
 * Density_Mode mixture (pm) of a neutral element by symbol (`DENSITY_FITS`, else
 * `DENSITY_FITS_EXT`: He, Li, Be, B, Ne): concentric isotropic Gaussians whose weights add up
 * to the valence electron count; null for an element with no fit (`shellDensity` draws it).
 * @param {string} symbol @returns {number[] | null}
 */
export function densityFit(symbol) {
  const d = DENSITY_FITS[symbol] ?? /** @type {Record<string, any>} */ (DENSITY_FITS_EXT)[symbol];
  if (!d) return null;
  return d.w.flatMap((/** @type {number} */ w, /** @type {number} */ k) => {
    const v = d.sigma[k] ** 2;
    return [w, 0, 0, 0, v, 0, 0, v, 0, v, 1];
  });
}
