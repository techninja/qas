/**
 * Renderer selection of the orbital clouds (canvas-first-ui task 15.2,
 * Req 21.2, 21.7; design §11 "Renderer selection"), pure, and the per-frame
 * flag the Canvas_Renderer reads to step aside for the Splat_Renderer.
 *
 * - The "Gaussian Splats" render toggle off: the Canvas_Renderer, no clouds.
 * - WebGPU usable (`createSplatRenderer` reported `supported`, not lost):
 *   the WebGPU Splat_Renderer at any scene size (60 fps at 384 atoms).
 * - Otherwise the splat Canvas fallback up to `CANVAS_SPLAT_MAX_ATOMS`, and
 *   above it the Canvas_Renderer's own glow, so the Req 18 budgets hold on
 *   the ~200- and ~400-atom reference scenes (Req 18.2, 18.3, 18.5, 21.7);
 *   or, above it while the Canvas_LOD budget holds (`lod`, task 31.3, Req
 *   41.4), the splat Canvas fallback for the Canvas_LOD cloud set
 *   (splatLod.js) and the Canvas_Renderer's glow for the rest.
 * @module sim/splat/splatChoice
 */

/**
 * Largest scene, in atoms, drawn with the splat Canvas fallback, measured on
 * the Reference_Device (task 15.2, `.check/cfui-15.2/`). The fallback adds
 * main-thread time per frame: ≤ 4.5 ms up to 64 atoms (water_cluster 4.2 ms),
 * 3.5–8.6 ms at 128 atoms, 3.0–7.4 ms at 192 (knallgas_3d 7.0 ms). With the
 * perf harness's light scene set to water_cluster (45 atoms) every Req 18
 * budget holds (60 fps, Trap Command 6.1 ms). With knallgas_3d (192) or
 * h2_cl2 (128) the render rate passes (57–58 fps) but the Trap Command
 * latency is 16.6–16.9 ms against 16.7 ms (6.4 ms with the clouds off). The
 * 384-atom water_liquid drops from 27–31 fps to 21–22 fps.
 *
 * Re-measured for the fitted Gaussians (task 21.2, `.check/cfui-21.2/
 * threshold-final.out`), the draw per frame: Density 1.5–2.8 ms and
 * Orbitals 3.0–5.6 ms up to 64 atoms, all at 60 fps; at 128 atoms (h2_cl2)
 * 6.6 and 13.0 ms (Orbitals 48 fps), at 192 (knallgas_3d) 3.9 and 6.9 ms,
 * above the ≤ 4.5 ms that kept the Req 18 budgets. The threshold stays at 64.
 *
 * Re-measured for the Orbitals_Mode lobe pass (task 21.5, `.check/cfui-21.5/
 * threshold.out`): Orbitals 0.6–1.8 ms up to 64 atoms, 6.4 ms at 128 (h2_cl2)
 * and 3.0 ms at 192 (knallgas_3d); Density unchanged, 7.4 ms at 128. Both
 * modes go over 4.5 ms at 128 atoms, so the threshold stays at 64.
 *
 * Re-measured for the full-fit lobe silhouettes (task 23.1, `.check/cfui-23.1/
 * threshold.out`): Orbitals 1.4–2.9 ms up to 64 atoms at 60 fps, 10.6 ms at
 * 128 (h2_cl2, 33 fps) and 7.8 ms at 192 (knallgas_3d); Density 1.6–3.5 ms up
 * to 64 and 9.2 ms at 128 on the same, busier run. Both stay under 4.5 ms up
 * to 64 atoms and go over it at 128, so the threshold stays at 64.
 *
 * Re-measured for Combined_Mode, the default (task 23.5, `.check/cfui-23.5/
 * threshold.out`), which draws both passes: 4.8 ms at 45 atoms (water_cluster,
 * 59.5 fps) and 2.5 ms at 64 (argon_cluster), against Orbitals 3.1 and 1.7 ms;
 * 15.3 ms at 128 (h2_cl2, 28 fps). The threshold stays at 64.
 */
export const CANVAS_SPLAT_MAX_ATOMS = 64;

/** @typedef {'webgpu' | 'splat-canvas' | 'canvas'} RendererKind */

/**
 * The renderer of the orbital clouds for one frame. `lod`: the Canvas_LOD budget holds (task
 * 31.3), so above `maxCanvasAtoms` without WebGPU the splat Canvas fallback still draws, for the
 * Canvas_LOD cloud set only.
 * @param {{ gpuSupported: boolean, atomCount: number, userToggle: boolean,
 *   maxCanvasAtoms?: number, lod?: boolean }} o
 * @returns {RendererKind}
 */
export function chooseRenderer({
  gpuSupported,
  atomCount,
  userToggle,
  maxCanvasAtoms = CANVAS_SPLAT_MAX_ATOMS,
  lod = false,
}) {
  if (!userToggle) return 'canvas';
  if (gpuSupported) return 'webgpu';
  return atomCount <= maxCanvasAtoms || lod ? 'splat-canvas' : 'canvas';
}

/** Whether a renderer kind draws the orbital clouds (and so shows the illustrative label). */
export const drawsClouds = (/** @type {RendererKind} */ kind) => kind !== 'canvas';

let clouds = false;
/** @type {ReadonlySet<number> | null} */
let only = null;
/**
 * Whether the Splat_Renderer draws clouds this frame, behind #simCanvas.
 * For each atom it draws (`cloudAtom`) the Canvas_Renderer draws no orbital
 * glow or |Ψ|² dots and no atom body: the symbols and charges only, with
 * the Selection rings as the selected atom's outline (rendererAtoms.js,
 * rendererAtomPass.js, rendererSelection.js, rendererBonds.js; task 21.5).
 */
export const splatClouds = () => clouds;
/**
 * Whether the Splat_Renderer draws atom `id`'s cloud this frame: every atom while clouds draw,
 * or, on the Canvas_LOD path (task 31.3), the cloud set's atoms only; the rest draw the glow.
 * @param {number | null | undefined} id
 */
export const cloudAtom = (id) => clouds && (only === null || only.has(/** @type {number} */ (id)));
/** The Canvas_LOD cloud set this frame; null while clouds draw for every atom, or for none. */
export const splatCloudSet = () => only;
/**
 * @param {boolean} on  clouds draw this frame
 * @param {ReadonlySet<number> | null} [ids]  the Canvas_LOD cloud set (null: every atom)
 */
export const setSplatClouds = (on, ids = null) => {
  clouds = Boolean(on);
  only = clouds ? ids : null;
};
