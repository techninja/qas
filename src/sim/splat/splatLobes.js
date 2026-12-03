/**
 * Orbitals_Mode lobe records (canvas-first-ui task 21.5; design §23
 * "Orbitals_Mode lobe contrast", candidates (c) and (a)), pure; drawn by
 * both paths (splatGpuLobes.js, splatCanvasLobes.js) in place of the summed
 * fitted Gaussians of buildInstances.
 *
 * A lobe is one hybrid lobe, one π p orbital, one plain valence orbital, or
 * a noble shell, with both charge states of the atom's partial charge
 * together (splatLobeMerge.js). Per lobe and phase its Gaussians (the Canvas
 * fallback's compact ones, splatCompact.js) merge into one 3D Gaussian of
 * the same electrons (the lobes by moment matching, an s or noble shell by
 * its iso radius), turned into the world by the lobe's rotation and
 * projected (Σ' = J·Σ·Jᵀ, the slab blur and the anti-aliasing floor added).
 * Its normaliser is P, the projected column peak of the lobe's + part, so
 * the + part peaks at n₀ = 1 and a hybrid's − back lobe at its own share
 * (≈ 0.21 side on for sp³); a part centred behind its atom draws a few per
 * cent lower (`depthTie`), and a part hidden behind its other phase seen end
 * on is not drawn. The draw paths take the per-pixel max over lobes
 * (splatLobeStyle.js), so overlapping lobes keep their own shapes. The
 * colour is the phase colour with the partial charge tint (splatCharge.js
 * `phaseColour`), and the tint shares (toward RICH, toward POOR) ride along
 * for the WebGPU tone pass.
 *
 * Record (LOBE_FLOATS float32): 0 sx, 1 sy (px), 2–3 axis a, 4–5 axis b
 * (σ-scaled, px), 6 n₀ (the part's normalised peak), 7 keep (1 − slab dim),
 * 8–10 colour (0–1), 11 phase sign (±1), 12 slab blur (0–1), 13 tint toward
 * RICH, 14 tint toward POOR, 15 lobe serial (1-based in the frame).
 * @module sim/splat/splatLobes
 */
import { slabFactor } from '#sim/renderSlab.js';
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';
import { phaseColour } from '#sim/splat/splatCharge.js';
import { atomFrame, frameMatrix, toWorld } from '#sim/splat/splatFrame.js';
import { BLUR_PM, MAX_GAUSSIANS } from '#sim/splat/splatInstances.js';
import { buildAtomMixture } from '#sim/splat/splatMixtures.js';
import { sceneBonding } from '#sim/splat/splatOrbitals.js';
import { MIN_VAR_PX, columnPeak, jacobianAt, projectCov } from '#sim/splat/splatProject.js';
import { ellipseAxes } from '#sim/splat/splatProject.js';
import { KERNEL_R } from '#sim/splat/splatShaders.js';
import { sceneOf } from '#sim/splat/splatScene.js';
import { LOBE_STYLE, lobeFill } from '#sim/splat/splatLobeStyle.js';
import { mergeLobes, momentGaussian, tintOf } from '#sim/splat/splatLobeMerge.js';

export { mergeLobes, tintOf };
export const LOBE_FLOATS = 16;
/** A part's peak opacity below which it is not drawn: half an 8-bit level. */
const FADE = 0.5 / 255;
const SHARP = { inSlab: true, dim: 0, blur: 0 };
/** A projected part: screen centre, px per pm, Σ' (px²), column peak, depth, depth tie, whether it exists. */
const part = () => ({ sx: 0, sy: 0, k: 0, xx: 0, xy: 0, yy: 0, amp: 0, z: 0, tie: 1, ok: false });

/**
 * The phase (0 +, 1 −) of a lobe's two parts that the other hides, seen end
 * on: its centre within 1 σ of the front part's (a p orbital along the view
 * axis); −1 when neither is. The hidden part is not drawn, so the Canvas
 * fallback's per-channel max does not mix the two phase colours there.
 * @param {ReturnType<typeof part>[]} ps
 */
function occluded(ps) {
  const [front, back] = ps[0].z >= ps[1].z ? [0, 1] : [1, 0];
  const f = ps[front];
  const [dx, dy] = [ps[back].sx - f.sx, ps[back].sy - f.sy];
  const det = f.xx * f.yy - f.xy * f.xy;
  const d2 = (f.yy * dx * dx - 2 * f.xy * dx * dy + f.xx * dy * dy) / Math.max(1e-12, det);
  return d2 < 1 ? back : -1;
}

/**
 * Lobe records of a Snapshot under a view (Orbitals_Mode).
 * @param {Pick<import('#sim/simProtocolDecode.js').Snapshot, 'nAtoms' | 'atoms' | 'nBonds' | 'bonds'>} snap
 * @param {import('#sim/splat/splatInstances.js').SplatView} view
 * @param {{ minVarPx?: number, maxLobes?: number }} [opts]
 * @param {{ data?: Float32Array, warned?: boolean }} [scratch]  reused output buffer
 * @returns {{ data: Float32Array, count: number, lobes: number }}
 */
export function buildLobeInstances(snap, view, opts = {}, scratch = {}) {
  const { minVarPx = MIN_VAR_PX, maxLobes = MAX_GAUSSIANS } = opts;
  const sc = sceneOf(snap, view);
  const bonding = sceneBonding(sc);
  const { xf } = view;
  let out = scratch.data ?? new Float32Array(256 * LOBE_FLOATS);
  let count = 0,
    serial = 0,
    over = 0;
  const g = new Float64Array(GAUSS_STRIDE),
    m = [0, 0, 0],
    c = [0, 0, 0, 0, 0, 0];
  const j = { sx: 0, sy: 0, k: 0, tx: 0, ty: 0 };
  const ps = [part(), part()];
  for (let k = 0; k < sc.n; k++) {
    const e = sc.el(k);
    if (!e) continue;
    const [first = null, second = null] = sc.nb[k].slice(0, 2).map((n) => sc.delta(k, n));
    const q = sc.q(k);
    const atom = { Z: e.Z, symbol: e.symbol, q };
    const am = buildAtomMixture(atom, 'orbitals', atomFrame(first, second), true, bonding(k));
    const P = sc.pos(k);
    const f = view.slab ? slabFactor(P[2], view.slab) : SHARP;
    const keep = 1 - f.dim,
      blurPm = BLUR_PM * f.blur;
    if (!am.parts.length || keep <= 1e-4 || !sc.place(P, am.extent + 3 * blurPm)) continue;
    const rgb = [phaseColour(1, q), phaseColour(-1, q)].map((x) => x.map((v) => v / 255));
    const [tr, tp] = tintOf(q);
    for (const { R, acc } of mergeLobes(am.parts, frameMatrix(am.frame)).values()) {
      for (let ph = 0; ph < 2; ph++) {
        const p = ps[ph];
        p.ok = momentGaussian(acc[ph], g);
        if (!p.ok) continue;
        toWorld(R, g, 0, P, m, c);
        projectCov(c, jacobianAt(xf, m[0], m[1], m[2], j), (j.k * blurPm) ** 2 + minVarPx, p);
        p.amp = columnPeak(g[0], p);
        p.z = m[2];
        p.tie = 1 - LOBE_STYLE.depthTie * Math.min(1, Math.max(0, (P[2] - m[2]) / 50));
      }
      const norm = ps[0].ok ? ps[0].amp : ps[1].amp;
      if (!(norm > 0)) continue;
      serial++;
      const hidden = ps[0].ok && ps[1].ok ? occluded(ps) : -1;
      for (let ph = 0; ph < 2; ph++) {
        const p = ps[ph];
        const n0 = p.ok && ph !== hidden ? (p.tie * p.amp) / norm : 0;
        if (!(lobeFill(n0, keep, f.blur) >= FADE)) continue;
        const rx = KERNEL_R * Math.sqrt(p.xx),
          ry = KERNEL_R * Math.sqrt(p.yy);
        if (p.sx < -rx || p.sx > 2 * xf.cx + rx || p.sy < -ry || p.sy > 2 * xf.cy + ry) continue;
        if (count >= maxLobes) {
          over++;
          continue;
        }
        if (out.length < (count + 1) * LOBE_FLOATS) {
          const grown = new Float32Array(2 * out.length);
          grown.set(out);
          out = grown;
        }
        const o = count++ * LOBE_FLOATS;
        out[o] = p.sx;
        out[o + 1] = p.sy;
        ellipseAxes(p.xx, p.xy, p.yy, out, o + 2);
        out.set([n0, keep, ...rgb[ph], ph ? -1 : 1, f.blur, tr, tp, serial], o + 6);
      }
    }
  }
  if (over && !scratch.warned) {
    scratch.warned = true;
    console.warn(`[splat] ${count + over} lobes past the cap of ${maxLobes}; ${over} not drawn`);
  }
  scratch.data = out;
  return { data: out, count, lobes: serial };
}
