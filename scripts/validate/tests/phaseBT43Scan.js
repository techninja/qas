/** Phase B T43 NaCl lattice scan. */
import { run as defaultRun } from '../harness.js';
import { parseRelax } from '../parse.js';
import { withConfig } from './baseline.js';
import { modelOf } from './phaseBRelax.js';

// ── T43: NaCl crystal lattice energy and lattice constant ────────────────────
/** T43 scene: 4×4×4 rock-salt cells, 256 Na⁺ + 256 Cl⁻. */
export const T43_SCENE = 'nacl_crystal';
/** Conventional cells per box edge (a = box edge / 4). */
export const T43_CELLS = 4;
/** Formula units (Na–Cl pairs) of the scene. */
export const T43_FU = 256;
/** Reference entries. */
export const T43_U_REF = 'nacl.lattice_energy';
export const T43_A_REF = 'nacl.lattice_constant';
/** Coarse box-scale grid 0.84…1.16, step 0.02 (a = 473.8…654.3 pm). */
export const T43_COARSE = Object.freeze(
  Array.from({ length: 17 }, (_, k) => +(0.84 + 0.02 * k).toFixed(3)),
);
/** Fine grid: 5 scales at this step around the coarse parabola vertex. */
export const T43_FINE_STEP = 0.004;
/** FIRE step cap per scan point (`--relax-steps`). */
export const T43_STEPS = 2000;
/** Concurrent CLI processes of a scan. */
const T43_JOBS = 8;

/**
 * @typedef {{ s: number, a: number, e: number, eRef: number, converged: boolean,
 *             chargeFailed: boolean, steps: number, qNa: number | null, model: string }} ScanPoint
 */
/**
 * One scan point: `nacl_crystal --relax --box-scale s` under `ctx.config`.
 * @param {number} s @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run]
 * @returns {Promise<ScanPoint>}
 */
export async function relaxAtScale(s, ctx = {}, run = defaultRun) {
  const args = [T43_SCENE, '--relax', '--box-scale', String(s), '--relax-steps', String(T43_STEPS)];
  const r = parseRelax((await run(withConfig(args, ctx.config))).stdout);
  const na = r.atoms.filter((x) => x.el === 'Na');
  return {
    s,
    a: Number(r.header.width_pm) / T43_CELLS,
    e: r.eKj,
    eRef: Number(r.header.e_ion_ref_kj),
    converged: r.converged,
    chargeFailed: r.header.charge_failed === '1',
    steps: Number(r.header.steps),
    qNa: na.length ? na.reduce((t, x) => t + x.q, 0) / na.length : null,
    model: modelOf(r),
  };
}
/** Map `f` over `xs` with at most `jobs` pending at once, results in order. */
async function pool(
  /** @type {number[]} */ xs,
  /** @type {(x: number) => Promise<ScanPoint>} */ f,
  jobs = T43_JOBS,
) {
  /** @type {ScanPoint[]} */ const out = [];
  for (let i = 0; i < xs.length; i += jobs)
    out.push(...(await Promise.all(xs.slice(i, i + jobs).map(f))));
  return out;
}
export { parabolaVertex } from './phaseBT43Math.js';
import { parabolaVertex } from './phaseBT43Math.js';
/**
 * Box-scale scan of `nacl_crystal` and its E(a) minimum.
 *
 * Method (`--relax` relaxes positions at a fixed box, so the box is
 * scanned): every point is a FIRE relaxation at 0 K (≤ T43_STEPS steps) of
 * the crystal with box and coordinates scaled by s. Coarse grid T43_COARSE;
 * its lowest converged point must have two converged, higher neighbours
 * (minimum bracketed). The parabola through those three gives a centre,
 * and 5 fine points at ±1, ±2 T43_FINE_STEP around it (all converged) are
 * fitted by least squares; the vertex is the lattice constant a* and the
 * minimum energy E*, which must lie inside the fine range. A failed
 * Charge_Model solve at any coarse point fails the scan before the fine grid.
 * @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run]
 */
export async function scanT43(ctx = {}, run = defaultRun) {
  const at = (/** @type {number} */ s) => relaxAtScale(s, ctx, run);
  const coarse = await pool([...T43_COARSE], at);
  const failed = coarse.find((p) => p.chargeFailed);
  if (failed)
    return {
      coarse,
      fine: [],
      vertex: null,
      why: `Charge_Model solve failed at box_scale ${failed.s} (${failed.model})`,
    };
  const ok = coarse.map((p) => p.converged);
  let k = -1;
  coarse.forEach((p, i) => {
    if (ok[i] && (k < 0 || p.e < coarse[k].e)) k = i;
  });
  if (
    k <= 0 ||
    k >= coarse.length - 1 ||
    !ok[k - 1] ||
    !ok[k + 1] ||
    coarse[k - 1].e <= coarse[k].e ||
    coarse[k + 1].e <= coarse[k].e
  )
    return {
      coarse,
      fine: [],
      vertex: null,
      why: `E(a) minimum not bracketed by converged coarse points (lowest at box_scale ${coarse[k]?.s ?? 'none'})`,
    };
  const v3 = parabolaVertex(coarse.slice(k - 1, k + 2));
  const s0 = coarse[k].s;
  const sc = v3 ? +((v3.a / coarse[k].a) * s0).toFixed(3) : s0;
  const fineS = [-2, -1, 0, 1, 2].map((j) => +(sc + j * T43_FINE_STEP).toFixed(4));
  const fine = await pool(fineS, at);
  const bad = fine.find((p) => !p.converged || p.chargeFailed);
  if (bad)
    return {
      coarse,
      fine,
      vertex: null,
      why: `fine point box_scale ${bad.s} not converged${bad.chargeFailed ? ' (Charge_Model solve failed)' : ''}`,
    };
  const v = parabolaVertex(fine);
  if (!v || v.a < fine[0].a || v.a > fine[fine.length - 1].a)
    return {
      coarse,
      fine,
      vertex: v,
      why: 'fine-grid parabola has no minimum inside the fine range',
    };
  return { coarse, fine, vertex: v, why: '' };
}
