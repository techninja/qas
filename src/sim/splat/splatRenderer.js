/**
 * Splat_Renderer (canvas-first-ui Req 21, 30.7–30.13; design §11, §23):
 * feature-detects WebGPU (`navigator.gpu`, an adapter, a device and both
 * pipelines) and draws the orbital clouds as fitted anisotropic 3D Gaussians
 * projected to exact screen ellipses (splatInstances.js, splatProject.js)
 * with one instanced draw (splatGpu.js); without WebGPU it returns the Canvas
 * fallback, which draws the same projected Gaussians as 2D gradients
 * (splatCanvas.js). Both read only Snapshot fields and the view's Camera
 * transform (Req 21.6) and show the illustrative label (Req 21.5).
 * Density_Mode draws the summed fitted Gaussians (buildInstances), each
 * atom over its own peak with its absolute density as the colour's value
 * (splatDisplay.js, task 23.2), so a diffuse cloud keeps its true size;
 * Orbitals_Mode draws each lobe from its full fitted mixture, normalised to
 * its orbital's peak, thresholded at the iso level, shaded as a surface and
 * combined by a per-pixel max (splatLobes.js, tasks 21.5 and 23.1), so
 * overlapping lobes stay distinct and both phases read; the Canvas fallback
 * draws each lobe's precomputed silhouette (splatLobeContour.js).
 * Combined_Mode, the default (task 23.5), draws the Orbitals_Mode lobes
 * over the Density_Mode records as a faint, desaturated backdrop
 * (splatBackdrop.js). Each draw publishes the lobes it drew
 * (splatLobeList.js `drawnLobes`, none in Density_Mode) for the
 * Canvas_Renderer's per-lobe labels (task 23.4).
 *
 *   const r = await createSplatRenderer(canvas, { mode: 'combined' });
 *   r.supported;                   // true: WebGPU; false: Canvas fallback (r.reason says why)
 *   r.draw(snapshot, view, mode?, lobeStyle?); // decodeSnapshot(), buildView() → records drawn
 *   r.resize(); r.destroy();
 *
 * Options: `mode` (the Cloud_Mode drawn when `draw` is given none,
 * splatMixtures.js CLOUD_MODES), `exposure` (pm² per electron), `minVarPx`
 * (the anti-aliasing floor, px²), `maxGaussians`, `label` (false: no
 * label), `gpu` (inject or, with undefined, hide `navigator.gpu`), `onLost`
 * (the device was lost; drawing stops and the caller falls back and reports
 * it, task 15.2; without it the loss is logged here), `quiet` (no fallback
 * log).
 * @module sim/splat/splatRenderer
 */
import { DEFAULT_EXPOSURE, buildInstances } from '#sim/splat/splatInstances.js';
import { buildLobeInstances } from '#sim/splat/splatLobes.js';
import { publishLobes } from '#sim/splat/splatLobeList.js';
import { CLOUD_MODES, DEFAULT_CLOUD_MODE } from '#sim/splat/splatMixtures.js';
import { createGpuSplat } from '#sim/splat/splatGpu.js';
import { createCanvasSplat } from '#sim/splat/splatCanvas.js';
import { labelMode, mountLabel } from '#sim/splat/splatLabel.js';
import { backdropRecords } from '#sim/splat/splatBackdrop.js';
import { lobeStyleOf } from '#sim/splat/splatLobeStyle.js';

export { DEFAULT_EXPOSURE };

/**
 * @typedef {object} SplatRendererOptions
 * @property {string} [mode]
 * @property {number} [exposure]
 * @property {number} [minVarPx]
 * @property {number} [maxGaussians]
 * @property {boolean} [label]
 * @property {any} [gpu]
 * @property {(reason: string) => void} [onLost]
 * @property {boolean} [quiet]
 */

/**
 * @param {HTMLCanvasElement} canvas  a canvas with no context yet
 * @param {SplatRendererOptions} [opts]
 */
export async function createSplatRenderer(canvas, opts = {}) {
  const pack = {
    exposure: opts.exposure ?? DEFAULT_EXPOSURE,
    minVarPx: opts.minVarPx,
    maxGaussians: opts.maxGaussians,
    compact: false,
    display: true, // the per-atom display mapping (splatDisplay.js, task 23.2)
  };
  const mode = CLOUD_MODES.includes(opts.mode ?? '') ? opts.mode : DEFAULT_CLOUD_MODE;
  const gpu = 'gpu' in opts ? opts.gpu : globalThis.navigator?.gpu;
  let lost = '';
  /** @type {any} */
  let impl = null;
  let reason = '';
  if (!gpu) reason = 'navigator.gpu is absent';
  else {
    try {
      impl = await createGpuSplat(canvas, gpu, {
        onLost: (r) => {
          lost = r;
          if (opts.onLost) opts.onLost(r);
          else console.warn(`[splat] ${r}`);
        },
      });
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    }
  }
  const supported = Boolean(impl);
  pack.compact = !supported; // the Canvas fallback draws each orbital's lobes merged per phase
  if (!impl) impl = createCanvasSplat(canvas);
  if (!supported && !opts.quiet)
    console.info(`[splat] WebGPU unavailable (${reason}); Canvas fallback`);
  const unmount = opts.label === false ? () => {} : mountLabel(canvas);
  /** @type {{ data?: Float32Array, warned?: boolean }} */
  const scratch = {};
  /** @type {{ data?: Float32Array, warned?: boolean }} */
  const lobeScratch = {};
  return {
    supported,
    kind: supported ? 'webgpu' : 'canvas',
    reason,
    adapter: impl.adapter,
    mode,
    /** Why drawing stopped ('' while drawing). */
    lost: () => lost || (impl.lost() ? 'no drawing context' : ''),
    /**
     * Draw a Snapshot under a view in a Cloud_Mode (default the renderer's) and
     * Lobe_Style (default faithful; task 25.1, the lobes of Orbitals and Combined only);
     * returns the records drawn (Combined_Mode: lobe parts + density; 0 if lost).
     * @param {import('#sim/splat/splatInstances.js').Snapshot} snapshot
     * @param {import('#sim/splat/splatInstances.js').SplatView} view
     * @param {string} [m] @param {string} [style]
     */
    draw(snapshot, view, m, style) {
      if (!snapshot || !view?.xf || impl.lost()) return 0;
      const cm = m && CLOUD_MODES.includes(m) ? m : mode;
      const lobeStyle = lobeStyleOf(style);
      if (opts.label !== false) labelMode(canvas, cm, lobeStyle);
      const opt = { ...pack, mode: 'density' };
      if (cm === 'density') {
        publishLobes(null);
        const { data, count } = buildInstances(snapshot, view, opt, scratch);
        return impl.frame(data, count, 'density') ? count : 0;
      }
      const lo = { minVarPx: opt.minVarPx, shapes: !supported, lobeStyle };
      const r = buildLobeInstances(snapshot, view, lo, lobeScratch);
      publishLobes(r.lobeList); // the lobes drawn, for the overlay's labels (task 23.4)
      if (cm === 'orbitals') return impl.frame(r.data, r.count, 'lobes', r) ? r.count : 0;
      // Combined_Mode (task 23.5): the Density_Mode records, desaturated, under the lobes.
      const d = buildInstances(snapshot, view, opt, scratch);
      backdropRecords(d.data, d.count);
      return impl.frame(d.data, d.count, 'combined', r) ? r.count + d.count : 0;
    },
    resize: () => impl.resize(),
    destroy() {
      unmount();
      impl.destroy();
    },
  };
}
