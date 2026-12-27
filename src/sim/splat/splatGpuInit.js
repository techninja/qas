/**
 * WebGPU set-up of the Splat_Renderer (splatGpu.js): adapter, device, the
 * two Density_Mode pipelines of splatShaders.js, the two Orbitals_Mode
 * lobe pipelines of splatLobeShaders.js and the Combined_Mode backdrop tone
 * of splatBackdrop.js, and a presentation probe on a scratch
 * canvas. It runs before the drawing canvas's context is taken, so any
 * failure (no adapter, a shader or pipeline error, or a device that cannot
 * present to a canvas, as headless SwiftShader on macOS) rejects with the
 * reason and leaves the canvas free for the Canvas fallback.
 * @module sim/splat/splatGpuInit
 */
import { SPLAT_WGSL, TONE_WGSL } from '#sim/splat/splatShaders.js';
import { LOBE_TONE_WGSL, LOBE_WGSL } from '#sim/splat/splatLobeShaders.js';
import { BACKDROP_TONE_WGSL } from '#sim/splat/splatBackdrop.js';

/** Format of the density target, and of the Orbitals_Mode tint, lobe and minus targets. */
export const ACC_FORMAT = 'rgba16float';
const ADD = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
const MAX = { srcFactor: 'one', dstFactor: 'one', operation: 'max' };
/** Premultiplied "under": the new layer goes behind what the canvas holds (the Combined_Mode backdrop). */
const UNDER = { srcFactor: 'one-minus-dst-alpha', dstFactor: 'one', operation: 'add' };

/** Vendor, architecture and fallback flag of an adapter, for honest reporting. @param {any} a */
export const adapterInfo = (a) => ({
  vendor: a.info?.vendor ?? '',
  architecture: a.info?.architecture ?? '',
  description: a.info?.description ?? '',
  fallback: Boolean(a.isFallbackAdapter ?? a.info?.isFallbackAdapter),
});

/**
 * Clear a 4×4 scratch canvas through `device`; rejects if the device cannot
 * present to a canvas.
 * @param {any} device @param {string} format
 */
async function probePresent(device, format) {
  const c = Object.assign(document.createElement('canvas'), { width: 4, height: 4 });
  const ctx = /** @type {any} */ (c.getContext('webgpu'));
  if (!ctx) throw new Error('no WebGPU canvas context');
  ctx.configure({ device, format, alphaMode: 'premultiplied' });
  device.pushErrorScope('validation');
  const enc = device.createCommandEncoder();
  const view = ctx.getCurrentTexture().createView();
  enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] }).end();
  device.queue.submit([enc.finish()]);
  const err = await device.popErrorScope();
  ctx.unconfigure();
  if (err) throw new Error(`WebGPU cannot present to a canvas: ${err.message.split('\n')[0]}`);
}

/**
 * @param {any} gpu  `navigator.gpu`
 * @returns {Promise<{ adapter: ReturnType<typeof adapterInfo>, device: any, format: string,
 *   splatPipe: any, tonePipe: any, lobePipe: any, lobeTonePipe: any, backdropPipe: any }>}  the
 *   Density_Mode pipelines (splat, tone), the Orbitals_Mode lobe pipelines (lobe, lobe tone) and
 *   the Combined_Mode backdrop tone (task 23.5), which blends under the lobes on the canvas
 */
export async function initGpu(gpu) {
  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no WebGPU adapter');
  const device = await adapter.requestDevice();
  const format = gpu.getPreferredCanvasFormat();
  const pipe = (/** @type {string} */ code, /** @type {any[]} */ targets) => {
    const module = device.createShaderModule({ code });
    return device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets },
      primitive: { topology: 'triangle-list' },
    });
  };
  const target = (/** @type {any} */ op) => ({
    format: ACC_FORMAT,
    blend: { color: op, alpha: op },
  });
  try {
    const [splatPipe, tonePipe, lobePipe, lobeTonePipe, backdropPipe] = await Promise.all([
      pipe(SPLAT_WGSL, [target(ADD)]),
      pipe(TONE_WGSL, [{ format }]),
      pipe(LOBE_WGSL, [target(ADD), target(MAX), target(MAX)]),
      pipe(LOBE_TONE_WGSL, [{ format }]),
      pipe(BACKDROP_TONE_WGSL, [{ format, blend: { color: UNDER, alpha: UNDER } }]),
    ]);
    await probePresent(device, format);
    const info = adapterInfo(adapter);
    const pipes = { splatPipe, tonePipe, lobePipe, lobeTonePipe, backdropPipe };
    return { adapter: info, device, format, ...pipes };
  } catch (e) {
    device.destroy();
    throw e;
  }
}
