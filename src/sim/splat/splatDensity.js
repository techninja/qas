/**
 * Density_Mode promolecule of the Splat_Renderer (canvas-first-ui
 * Req 30.20–30.22; design §23), pure.
 *
 * Each atom draws its fitted total valence density (splatMixtures.js: the
 * neutral atom's `densityFit`, an ion's subshell s shapes), concentric
 * isotropic Gaussians, and the field is their sum, the promolecule
 * ρ₀ = Σ ρ_a: bonded atoms merge into shared density, in any order
 * (Property 20).
 *
 * Bond term (the optional mild enhancement of Req 30.21). The density
 * difference Δρ = ρ − ρ₀ of a covalent bond is a density increase between
 * the nuclei shared equally by both, and that of an ionic bond stays on one
 * nucleus (R. F. W. Bader, W. H. Henneker and P. E. Cade, J. Chem. Phys. 46,
 * 3341, 1967). So a bond of Lewis order BO (splatHybrid.js `bondOrders`)
 * draws one isotropic Gaussian at its midpoint, σ = BOND_WIDTH · its length
 * (at least BOND_MIN_PM), of BOND_CHARGE · BO · covalency electrons
 * (splatCharge.js `covalency`, 1 − (Δq/2)²: none for a full ion pair). Half
 * comes from each atom, whose density is scaled down by the electrons it
 * gives, so Δρ integrates to 0 and the electrons drawn do not change. An
 * atom gives at most GIVE_MAX of its electrons, and a bond to an atom that
 * draws none (H⁺) has no term. BOND_CHARGE is a chosen illustrative size,
 * not a computed deformation density: it raises the column density at the
 * bond midpoint by 6 % (O–H in water), 14 % (C–H, O=O), 23 % (N≡N) and
 * 66 % for H₂'s small atoms (`.check/cfui-21.4/bondGain.out`).
 * @module sim/splat/splatDensity
 */
import { cloudColour, cloudElectrons, covalency } from '#sim/splat/splatCharge.js';
import { packMixture } from '#sim/splat/splatCompact.js';
import { IDENTITY } from '#sim/splat/splatFrame.js';
import { bondOrders } from '#sim/splat/splatHybrid.js';

/** Electrons a bond of order 1 draws at its midpoint (taken from its atoms). */
export const BOND_CHARGE = 0.1;
/** σ of the bond Gaussian over the bond length. */
export const BOND_WIDTH = 0.2;
/** Shortest bond length the σ is taken at, pm (H₂ is 74 pm), so a collapsed bond stays finite. */
export const BOND_MIN_PM = 50;
/** σ (pm) of the bond Gaussian of a bond `r` pm long. @param {number} r */
export const bondSigma = (r) => BOND_WIDTH * Math.max(BOND_MIN_PM, r);
/** The largest share of its electrons an atom gives to its bonds. */
export const GIVE_MAX = 0.25;
/** Record kind of a bond term (radial, × the phase sign; an atom's radial Gaussians are 2). */
export const BOND_KIND = 3;

/** @typedef {{ a: number, b: number, w: number, fa: number }} BondTerm  w electrons, fa the share atom a gave */
/**
 * @typedef {object} DensitySource  a bond term as the renderer draws it (splatInstances.js)
 * @property {{ frame: number[][], parts: { mix: import('#sim/splat/splatCompact.js').AtomMixture, w: number }[], extent: number }} am
 * @property {number[]} P  midpoint, pm
 * @property {(number[] | null)[]} rgb  colour (sRGB 0–255), and no − phase colour
 * @property {number} share  1
 * @property {number} radial  BOND_KIND: the record kind that marks a bond term (splatProject.js)
 * @property {number[]} of  its atoms a, b and the share fa atom a gave (the display mapping, splatPeak.js)
 */

/**
 * Bond terms of a bond graph: the share of its density each atom keeps, and
 * per bond (a < b) its electrons and the share atom a gave.
 * @param {{ Z: number, q: number }[]} atoms  Z 0: not drawn
 * @param {number[][]} nb  bond neighbours of each atom (each bond at both atoms)
 * @param {number[][]} orders  the order of bond k–nb[k][i] at [k][i]
 * @returns {{ keep: Float64Array, bonds: BondTerm[] }}
 */
export function bondTerms(atoms, nb, orders) {
  const e = atoms.map((x) => (x.Z > 0 ? cloudElectrons(x.Z, x.q) : 0));
  const give = nb.map((l, a) =>
    l.map((b, i) =>
      e[a] > 0 && e[b] > 0
        ? 0.5 * BOND_CHARGE * orders[a][i] * covalency(atoms[a].q, atoms[b].q)
        : 0,
    ),
  );
  const total = give.map((g) => g.reduce((t, x) => t + x, 0));
  const cut = total.map((t, a) => (t > GIVE_MAX * e[a] ? (GIVE_MAX * e[a]) / t : 1));
  const keep = Float64Array.from(e, (n, a) => (n > 0 ? 1 - (total[a] * cut[a]) / n : 1));
  /** @type {BondTerm[]} */
  const bonds = [];
  nb.forEach((l, a) =>
    l.forEach((b, i) => {
      if (b < a) return;
      const ga = give[a][i] * cut[a],
        gb = give[b][nb[b].indexOf(a)] * cut[b];
      if (ga + gb > 0) bonds.push({ a, b, w: ga + gb, fa: ga / (ga + gb) });
    }),
  );
  return { keep, bonds };
}

/** One isotropic Gaussian of `w` electrons and variance `v` pm², packed. @param {number} w @param {number} v */
export const bondMixture = (w, v) => packMixture([w, 0, 0, 0, v, 0, 0, v, 0, v, 1]);

/**
 * Density_Mode bond terms of a scene (splatScene.js `sceneOf`) with its
 * Lewis bond orders: the share of its density each atom keeps, and each
 * bond Gaussian at its minimum-image midpoint, coloured by its atoms'
 * cloud colours weighted by the electrons each gave.
 * @param {ReturnType<typeof import('#sim/splat/splatScene.js').sceneOf>} sc
 * @returns {{ keep: Float64Array, bonds: DensitySource[] }}
 */
export function sceneDensity(sc) {
  const atoms = Array.from({ length: sc.n }, (_, k) => ({ Z: sc.el(k)?.Z ?? 0, q: sc.q(k) }));
  const t = bondTerms(
    atoms,
    sc.nb,
    bondOrders(
      atoms.map((x) => x.Z),
      sc.nb,
    ),
  );
  // On the Canvas_LOD path (task 31.3) a bond draws while either of its atoms draws.
  const drawn = t.bonds.filter(({ a, b }) => sc.drawn(a) || sc.drawn(b));
  const bonds = drawn.map(({ a, b, w, fa }) => {
    const d = sc.delta(a, b),
      Pa = sc.pos(a);
    const r = Math.hypot(d[0], d[1], d[2]);
    const [ca, cb] = [a, b].map((k) => cloudColour(sc.el(k)?.rgb ?? [0, 0, 0], sc.q(k)));
    const mix = bondMixture(w, bondSigma(r) ** 2);
    return {
      am: { frame: IDENTITY, parts: [{ mix, w: 1 }], extent: mix.extent },
      P: Pa.map((x, c) => x + d[c] / 2),
      rgb: [ca.map((v, i) => fa * v + (1 - fa) * cb[i]), null],
      share: 1,
      radial: BOND_KIND,
      of: [a, b, fa],
    };
  });
  return { keep: t.keep, bonds };
}
