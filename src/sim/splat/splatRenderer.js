/**
 * Splat_Renderer (canvas-first-ui Req 21; design §11): feature-detects
 * WebGPU (`navigator.gpu`, an adapter, a device and both pipelines) and
 * draws the illustrative orbital clouds with one instanced Gaussian draw
 * (splatGpu.js); without WebGPU it returns the Canvas fallback, which draws
 * the same templates as sprites (splatCanvas.js). Both read only Snapshot
 * fields and the view's Camera transform (Req 21.6) and show the
 * illustrative label (Req 21.5).
 *
 *   const r = await createSplatRenderer(canvas, { points: 256 });
 *   r.supported;            // true: WebGPU; false: Canvas fallback (r.reason says why)
 *   r.draw(snapshot, view); // decodeSnapshot() result, buildView() result → instances drawn
 *   r.resize(); r.destroy();
 *
 * Options: `points` (per template, the main performance knob), `exposure`
 * (pm² per electron), `minSigmaPx`, `label` (false: no label), `gpu`
 * (inject or, with undefined, hide `navigator.gpu`), `onLost` (the device
 * was lost; drawing stops and the caller falls back and reports it, task
 * 15.2; without it the loss is logged here), `quiet` (no fallback log).
 * @module sim/splat/splatRenderer
 */
import { createRegistry } from '#sim/splat/splatRegistry.js';
import { DEFAULT_POINTS } from '#sim/splat/splatTemplates.js';
import { buildInstances } from '#sim/splat/splatInstances.js';
import { createGpuSplat } from '#sim/splat/splatGpu.js';
import { createCanvasSplat } from '#sim/splat/splatCanvas.js';
import { mountLabel } from '#sim/splat/splatLabel.js';

/**
 * Column density scale, pm² per electron. The column through a nucleus is
 * N_e(2ζ)²/(24π) for a 2p shell and N_e(2ζ)²/(4π) for 1s, so after the tone
 * map an O valence cloud is ≈ 88 % opaque at its centre and an H 1s ≈ 35 %.
 */
export const DEFAULT_EXPOSURE = 4500;

/**
 * @typedef {object} SplatRendererOptions
 * @property {number} [points]
 * @property {number} [exposure]
 * @property {number} [minSigmaPx]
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
  const points = opts.points ?? DEFAULT_POINTS;
  const registry = createRegistry(points);
  const exposure = opts.exposure ?? DEFAULT_EXPOSURE;
  const gpu = 'gpu' in opts ? opts.gpu : globalThis.navigator?.gpu;
  let lost = '';
  /** @type {any} */
  let impl = null;
  let reason = '';
  if (!gpu) reason = 'navigator.gpu is absent';
  else {
    try {
      impl = await createGpuSplat(canvas, gpu, {
        registry,
        exposure,
        minSigmaPx: opts.minSigmaPx ?? 0.75,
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
  if (!impl) impl = createCanvasSplat(canvas, { registry, exposure });
  if (!supported && !opts.quiet)
    console.info(`[splat] WebGPU unavailable (${reason}); Canvas fallback`);
  const unmount = opts.label === false ? () => {} : mountLabel(canvas);
  /** @type {{ data?: Float32Array }} */
  const scratch = {};
  return {
    supported,
    kind: supported ? 'webgpu' : 'canvas',
    reason,
    adapter: impl.adapter,
    points,
    registry,
    /** Why drawing stopped ('' while drawing). */
    lost: () => lost || (impl.lost() ? 'no drawing context' : ''),
    /**
     * Draw a Snapshot under a view; returns the instances drawn (0 if lost).
     * @param {import('#sim/splat/splatInstances.js').Snapshot} snapshot
     * @param {import('#sim/splat/splatInstances.js').SplatView} view
     */
    draw(snapshot, view) {
      if (!snapshot || !view?.xf || impl.lost()) return 0;
      const { data, count } = buildInstances(snapshot, view, registry, scratch);
      return impl.frame(data, count) ? count : 0;
    },
    resize: () => impl.resize(),
    destroy() {
      unmount();
      impl.destroy();
    },
  };
}
