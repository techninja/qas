/**
 * Per-frame Gaussian instances of the Splat_Renderer (pure). Reads only
 * Snapshot fields (Req 21.6): per atom the id, element, partial charge and
 * position, and the bond list (splatScene.js); plus the view's shared Camera
 * transform (`view.xf`), its locality radius about `view.center` and its
 * Focal_Slab (`view.slab`).
 *
 * Per atom: the cached mixtures of its Cloud_Mode and charge states
 * (splatMixtures.js `buildAtomMixture`; in Orbitals_Mode a bonded atom's
 * hybrid lobes from the bond graph, splatOrbitals.js `sceneBonding`), each
 * turned into the world by its own rotation or the atom's frame
 * (splatFrame.js `atomFrame`, `toWorld`: mean P + R·μ, covariance R·Σ·Rᵀ),
 * each Gaussian projected to its screen ellipse at its own mean
 * (splatProject.js) and written as one record. The colour follows the
 * partial charge (splatCharge.js `cloudColour`), and in Orbitals_Mode the
 * Gaussian's phase, tinted by the charge (`phaseColour`). In Density_Mode
 * the bond Gaussians follow the atoms, one serial each, and the atoms give
 * them their electrons (splatDensity.js `sceneDensity`). Outside the
 * Focal_Slab (renderSlab.js `slabFactor`) the weight is × (1 − dim) and Σ'
 * gains the blur (BLUR_PM · blur, pm). An atom's radial Gaussians come
 * first. PBC ghosts are not drawn. Past `maxGaussians` the rest are dropped
 * and that is logged once. With `display` (the renderer's Density_Mode, task
 * 23.2) a source is over its own peak, its colour × its value (splatPeak.js).
 * @module sim/splat/splatInstances
 */
import { slabFactor } from '#sim/renderSlab.js';
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';
import { cloudColour, phaseColour } from '#sim/splat/splatCharge.js';
import { sceneDensity } from '#sim/splat/splatDensity.js';
import { atomFrame, frameMatrix, toWorld } from '#sim/splat/splatFrame.js';
import { buildAtomMixture } from '#sim/splat/splatMixtures.js';
import { mixtureModeOf } from '#sim/splat/splatCloudMode.js';
import { sceneBonding } from '#sim/splat/splatOrbitals.js';
import { displayScale, displayScales } from '#sim/splat/splatPeak.js';
import { INST_FLOATS, MIN_VAR_PX, columnPeak } from '#sim/splat/splatProject.js';
import { jacobianAt, projectCov, writeRecord } from '#sim/splat/splatProject.js';
import { KERNEL_R } from '#sim/splat/splatShaders.js';
import { sceneOf } from '#sim/splat/splatScene.js';

export { INST_FLOATS };
/** Column density scale, pm² per electron: an O valence column peaks at 3.2, an H 1s at 0.53. */
export const DEFAULT_EXPOSURE = 4500;
/** Most Gaussians drawn in one frame (48 bytes each on the GPU). */
export const MAX_GAUSSIANS = 65536;
/** Slab blur at blur 1: the σ, pm, of the defocus added to every Gaussian. */
export const BLUR_PM = 40;
/** Gaussians of fewer electrons than this are not drawn. */
const W_MIN = 1e-5;
const SHARP = { inSlab: true, dim: 0, blur: 0 };
/** sRGB 0–255 → 0–1, × the value `v`. @param {number[]} c @param {number} v */
const unitRgb = (c, v) => c.map((x) => (x * v) / 255);

/** @typedef {import('#sim/simProtocolDecode.js').Snapshot} Snapshot */
/**
 * @typedef {object} SplatView  the `buildView` result, or at least its Camera transform
 * @property {import('#sim/renderTransform.js').ViewTransform} xf
 * @property {number[]} [center]  locality centre, pm (renderLocality.js); default `xf.focus`
 * @property {number} [radius]  locality radius about `center`, pm (Infinity: whole box)
 * @property {import('#sim/renderSlab.js').FocalSlab} [slab]
 */
/**
 * @typedef {object} PackOptions
 * @property {string} [mode]  the mixture set: 'density', else 'orbitals' (splatCloudMode.js `mixtureModeOf`)
 * @property {number} [exposure]  pm² per electron
 * @property {number} [minVarPx]  anti-aliasing floor, px²
 * @property {number} [maxGaussians]
 * @property {boolean} [compact]  each orbital's lobes merged per phase (the Canvas fallback)
 * @property {boolean} [display]  Density_Mode: each source over its own peak, its value in the colour
 */

/**
 * Instances of a Snapshot under a view.
 * @param {Pick<Snapshot, 'nAtoms' | 'atoms' | 'nBonds' | 'bonds'>} snap
 * @param {SplatView} view @param {PackOptions} [opts]
 * @param {{ data?: Float32Array, warned?: boolean }} [scratch]  reused output buffer
 * @returns {{ data: Float32Array, count: number }}
 */
export function buildInstances(snap, view, opts = {}, scratch = {}) {
  const { exposure = DEFAULT_EXPOSURE, minVarPx = MIN_VAR_PX } = opts;
  const { maxGaussians = MAX_GAUSSIANS, compact = false } = opts;
  const mode = mixtureModeOf(opts.mode);
  const orbitals = mode === 'orbitals';
  const sc = sceneOf(snap, view);
  const bonding = orbitals ? sceneBonding(sc) : () => null;
  const dens = orbitals ? null : sceneDensity(sc);
  const per = opts.display && dens ? displayScales(sc.n) : null;
  const ds = { inv: 1, val: 1 };
  const { xf } = view;
  let out = scratch.data ?? new Float32Array(256 * INST_FLOATS);
  let [count, serial, over] = [0, 0, 0];
  const m = [0, 0, 0],
    c = [0, 0, 0, 0, 0, 0];
  const j = { sx: 0, sy: 0, k: 0, tx: 0, ty: 0 },
    p = { sx: 0, sy: 0, k: 0, xx: 0, xy: 0, yy: 0 };
  /** Atom k as a source (Density_Mode: × the share it keeps), or null without an element. @param {number} k */
  const atomSource = (k) => {
    const e = sc.el(k);
    if (!e || !sc.drawn(k)) return null;
    const [first = null, second = null] = sc.nb[k].slice(0, 2).map((n) => sc.delta(k, n));
    const frame = atomFrame(first, second);
    const q = sc.q(k);
    const am = buildAtomMixture({ Z: e.Z, symbol: e.symbol, q }, mode, frame, compact, bonding(k));
    const rgb = orbitals ? [phaseColour(1, q), phaseColour(-1, q)] : [cloudColour(e.rgb, q), null];
    return { am, P: sc.pos(k), rgb, share: dens ? dens.keep[k] : 1, radial: 2 };
  };
  for (let k = 0; k < sc.n + (dens?.bonds.length ?? 0); k++) {
    const src = k < sc.n ? atomSource(k) : dens?.bonds[k - sc.n];
    if (!src || (per && !(displayScale(src, k, exposure, per, ds).inv > 0))) continue;
    const { am, P } = src;
    const f = view.slab ? slabFactor(P[2], view.slab) : SHARP;
    const keep = 1 - f.dim,
      blurPm = BLUR_PM * f.blur;
    if (!am.parts.length || keep <= 1e-4 || !sc.place(P, am.extent + 3 * blurPm)) continue;
    const [plus, minus] = src.rgb.map((x) => x && unitRgb(x, ds.val));
    const R0 = frameMatrix(am.frame);
    serial++;
    for (const radialPass of [1, 0])
      for (const { mix, w: share, R = R0 } of am.parts)
        for (let i = 0, o = 0; i < mix.n; i++, o += GAUSS_STRIDE) {
          const w = mix.g[o] * share * keep * src.share;
          if (mix.radial[i] !== radialPass || Math.abs(w) < W_MIN) continue;
          toWorld(R, mix.g, o, P, m, c);
          projectCov(c, jacobianAt(xf, m[0], m[1], m[2], j), (j.k * blurPm) ** 2 + minVarPx, p);
          const rx = KERNEL_R * Math.sqrt(p.xx),
            ry = KERNEL_R * Math.sqrt(p.yy);
          if (p.sx < -rx || p.sx > xf.w + rx || p.sy < -ry || p.sy > xf.h + ry) continue;
          if (count >= maxGaussians) {
            over++;
            continue;
          }
          if (out.length < (count + 1) * INST_FLOATS) {
            const grown = new Float32Array(2 * out.length);
            grown.set(out);
            out = grown;
          }
          const sign = mix.g[o + 10] < 0 ? -1 : 1;
          const kind = sign * (radialPass ? src.radial : 1);
          const rgb = /** @type {number[]} */ (sign < 0 && minus ? minus : plus);
          writeRecord(out, count++, p, exposure * columnPeak(w, p) * ds.inv, serial, rgb, kind);
        }
  }
  if (over && !scratch.warned) {
    scratch.warned = true;
    console.warn(
      `[splat] ${count + over} Gaussians past the cap of ${maxGaussians}; ${over} not drawn`,
    );
  }
  scratch.data = out;
  return { data: out, count };
}
