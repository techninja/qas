/**
 * Orbitals_Mode lobe records (canvas-first-ui task 21.5, design §23; full
 * fitted mixtures since task 23.1, Req 31.1–31.5, design §24), pure; drawn
 * by both paths (splatGpuLobes.js, splatCanvasLobes.js) in place of the
 * summed fitted Gaussians of buildInstances.
 *
 * A lobe (a hybrid lobe, a π p orbital, a plain valence orbital or a noble
 * shell; both charge states together, splatLobeMerge.js) has two parts,
 * its phases: its full fitted Gaussians turned and projected (the task 21.2
 * Σ' and column peak, splatLobeParts.js), normalised by P, the peak of the
 * + part's summed column (mean shift, splatLobeGauss.js), so the + part
 * peaks at n₀ = 1 and a hybrid's − back lobe at its share; a part behind
 * its atom draws a few per cent lower (`depthTie`), and one hidden behind
 * its other phase end on is not drawn. Each part packs its Gaussians ×
 * tie/P (splatLobePack.js) for the WebGPU fragment to sum and threshold;
 * the Canvas fallback draws its precomputed silhouette (splatLobeContour.js).
 * Both take the per-pixel max over lobes, so overlapping lobes stay apart.
 *
 * Record (LOBE_FLOATS float32): 0–1 the part's moment centre, 2–5 its σ
 * axes a, b (px), 6 n₀, 7 keep (1 − slab dim), 8–10 colour (0–1, tinted),
 * 11 phase sign, 12 slab blur, 13–14 tint toward RICH, POOR, 15 lobe serial
 * (1-based), 16 first Gaussian, 17 Gaussian count, 18 height scale h (the
 * minor σ, px), 19 shape (−1: none), 20–25 quad centre and half-axes (px),
 * 26–27 nucleus (px), 28–29 cos, sin of the lobe axis's screen angle, 30
 * its tilt from the view axis (rad), 31 px per shape pm, 32 the atom's
 * display value, × the fill (not the rim; splatPeak.js, task 23.2), 33–35 0.
 * `lobeList` names each lobe drawn, with its anchor (splatLobeList.js, task 23.4).
 * @module sim/splat/splatLobes
 */
import { slabFactor } from '#sim/renderSlab.js';
import { phaseColour } from '#sim/splat/splatCharge.js';
import { atomFrame, frameMatrix } from '#sim/splat/splatFrame.js';
import { BLUR_PM, DEFAULT_EXPOSURE as EXPOSURE, MAX_GAUSSIANS } from '#sim/splat/splatInstances.js';
import { atomValue } from '#sim/splat/splatPeak.js'; // the Density_Mode brightness of its atom
import { buildAtomMixture } from '#sim/splat/splatMixtures.js';
import { sceneBonding } from '#sim/splat/splatOrbitals.js';
import { MIN_VAR_PX, ellipseAxes, jacobianAt } from '#sim/splat/splatProject.js';
import { sceneOf } from '#sim/splat/splatScene.js';
import { LOBE_STYLE, lobeFill } from '#sim/splat/splatLobeStyle.js';
import { lobeGroups, tintOf } from '#sim/splat/splatLobeMerge.js';
import { newSet, setMoments, setPeak } from '#sim/splat/splatLobeGauss.js';
import { LOBE_GAUSS_FLOATS, growF32 as grow, packSet } from '#sim/splat/splatLobePack.js';
import { lobeShape, occluded, offScreen, projectPhase } from '#sim/splat/splatLobeParts.js';
import { newLobeList, pushLobe, resetLobeList } from '#sim/splat/splatLobeList.js';

export { lobeGroups, tintOf, LOBE_GAUSS_FLOATS };
export const LOBE_FLOATS = 36;
/** Most lobe Gaussians drawn in one frame (32 bytes each on the GPU). */
export const MAX_LOBE_GAUSSIANS = 65536;
/** A part's peak opacity below which it is not drawn: half an 8-bit level. */
const FADE = 0.5 / 255;
const SHARP = { inSlab: true, dim: 0, blur: 0 };
const moments = () => ({ W: 0, sx: 0, sy: 0, z: 0, xx: 0, xy: 0, yy: 0 });

/**
 * Lobe records and their Gaussians of a Snapshot under a view (Orbitals_Mode).
 * @param {Pick<import('#sim/simProtocolDecode.js').Snapshot, 'nAtoms' | 'atoms' | 'nBonds' | 'bonds'>} snap
 * @param {import('#sim/splat/splatInstances.js').SplatView} view
 * @param {{ minVarPx?: number, maxLobes?: number, maxGaussians?: number, shapes?: boolean,
 *   lobeStyle?: string }} [opts]  shapes: the Canvas fallback's silhouette fields (else 19 is
 *   −1 and 28–31 are 0); lobeStyle: 'faithful' (default) or 'textbook' (task 25.1)
 * @param {{ data?: Float32Array, gauss?: Float32Array, tmp?: any[], warned?: boolean,
 *   lobeList?: import('#sim/splat/splatLobeList.js').LobeList }} [scratch]  the reused buffers
 * @returns {{ data: Float32Array, count: number, lobes: number, gauss: Float32Array,
 *   gaussCount: number, lobeList: import('#sim/splat/splatLobeList.js').LobeList }}
 */
export function buildLobeInstances(snap, view, opts = {}, scratch = {}) {
  const { minVarPx = MIN_VAR_PX, maxLobes = MAX_GAUSSIANS, shapes = true, lobeStyle } = opts;
  const maxG = opts.maxGaussians ?? MAX_LOBE_GAUSSIANS;
  const sc = sceneOf(snap, view);
  const bonding = sceneBonding(sc);
  const { xf } = view;
  let out = scratch.data ?? new Float32Array(64 * LOBE_FLOATS);
  let gauss = scratch.gauss ?? new Float32Array(512 * LOBE_GAUSS_FLOATS);
  const tmp = (scratch.tmp ??= [[newSet(), newSet()], [moments(), moments()], new Float32Array(8)]);
  const [sets, mo, ax] = tmp;
  const list = resetLobeList((scratch.lobeList ??= newLobeList()));
  let [count, gcount, serial, over] = [0, 0, 0, 0];
  const jn = { sx: 0, sy: 0, k: 0, tx: 0, ty: 0 };
  const peak = [0, 0],
    tie = [1, 1],
    shp = new Float32Array(5);
  for (let k = 0; k < sc.n; k++) {
    const e = sc.el(k);
    if (!e || !sc.drawn(k)) continue;
    const [first = null, second = null] = sc.nb[k].slice(0, 2).map((n) => sc.delta(k, n));
    const q = sc.q(k);
    const atom = { Z: e.Z, symbol: e.symbol, q };
    const fr = atomFrame(first, second);
    const am = buildAtomMixture(atom, 'orbitals', fr, false, bonding(k), lobeStyle);
    const P = sc.pos(k);
    const f = view.slab ? slabFactor(P[2], view.slab) : SHARP;
    const keep = 1 - f.dim,
      blurPm = BLUR_PM * f.blur;
    if (!am.parts.length || keep <= 1e-4 || !sc.place(P, am.extent + 3 * blurPm)) continue;
    const rgb = [phaseColour(1, q), phaseColour(-1, q)].map((x) => x.map((v) => v / 255));
    const [tr, tp, val] = [...tintOf(q), atomValue(atom, EXPOSURE)];
    jacobianAt(xf, P[0], P[1], P[2], jn);
    for (const [key, items] of lobeGroups(am.parts, frameMatrix(am.frame))) {
      const drawn = count;
      for (let ph = 0; ph < 2; ph++) {
        setMoments(projectPhase(items, ph, P, xf, blurPm, minVarPx, sets[ph]), mo[ph]);
        peak[ph] = mo[ph].W > 1e-4 ? setPeak(sets[ph], mo[ph].sx, mo[ph].sy) : 0;
        tie[ph] = 1 - LOBE_STYLE.depthTie * Math.min(1, Math.max(0, (P[2] - mo[ph].z) / 50));
      }
      const norm = peak[0] > 0 ? peak[0] : peak[1];
      if (!(norm > 0)) continue;
      serial++;
      const hidden = peak[0] > 0 && peak[1] > 0 ? occluded(mo) : -1;
      if (shapes) lobeShape(items, jn.k, shp);
      for (let ph = 0; ph < 2; ph++) {
        const s = sets[ph],
          M = mo[ph];
        const n0 = peak[ph] > 0 && ph !== hidden ? (tie[ph] * peak[ph]) / norm : 0;
        if (!(lobeFill(n0, keep, f.blur) >= FADE)) continue;
        if (count >= maxLobes || gcount + s.n > maxG) {
          over++;
          continue;
        }
        out = grow(out, (count + 1) * LOBE_FLOATS);
        gauss = grow(gauss, (gcount + s.n) * LOBE_GAUSS_FLOATS);
        const o = count * LOBE_FLOATS;
        ellipseAxes(M.xx, M.xy, M.yy, ax);
        const la = Math.hypot(ax[0], ax[1]);
        const ux = la > 0 ? ax[0] / la : 1,
          uy = la > 0 ? ax[1] / la : 0;
        packSet(s, tie[ph] / norm, gauss, gcount, ux, uy, M.sx, M.sy, out, o + 20);
        if (offScreen(out, o + 20, xf)) continue;
        const h = Math.max(1, Math.hypot(ax[2], ax[3]));
        out.set([M.sx, M.sy, ax[0], ax[1], ax[2], ax[3], n0, keep, ...rgb[ph]], o);
        out.set(
          [ph ? -1 : 1, f.blur, tr, tp, serial, gcount, s.n, h, shapes ? shp[0] : -1],
          o + 11,
        );
        out.set([jn.sx, jn.sy, shp[1], shp[2], shp[3], shp[4], val, 0, 0, 0], o + 26);
        if (!shapes) out.fill(0, o + 28, o + 32);
        count++;
        gcount += s.n;
      }
      if (count > drawn) pushLobe(list, sc, k, key, mo[peak[0] > 0 ? 0 : 1], jn, P[2], keep);
    }
  }
  if (over && !scratch.warned) {
    scratch.warned = true;
    const caps = `${maxLobes} parts, ${maxG} Gaussians`;
    console.warn(`[splat] ${count + over} lobe parts past the caps (${caps}); ${over} not drawn`);
  }
  Object.assign(scratch, { data: out, gauss });
  return { data: out, count, lobes: serial, gauss, gaussCount: gcount, lobeList: list };
}
