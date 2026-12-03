/**
 * WebGPU set-up of the Splat_Renderer (splatGpu.js): adapter, device, the
 * two pipelines of splatShaders.js, and a presentation probe on a scratch
 * canvas. It runs before the drawing canvas's context is taken, so any
 * failure (no adapter, a shader or pipeline error, or a device that cannot
 * present to a canvas, as headless SwiftShader on macOS) rejects with the
 * reason and leaves the canvas free for the Canvas fallback.
 * @module sim/splat/splatGpuInit
 */
import { SPLAT_WGSL, TONE_WGSL } from '#sim/splat/splatShaders.js';

/** Format of the density target. */
export const ACC_FORMAT = 'rgba16float';
const ADD = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };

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
 *   splatPipe: any, tonePipe: any }>}
 */
export async function initGpu(gpu) {
  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no WebGPU adapter');
  const device = await adapter.requestDevice();
  const format = gpu.getPreferredCanvasFormat();
  const pipe = (/** @type {string} */ code, /** @type {any} */ target) => {
    const module = device.createShaderModule({ code });
    return device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [target] },
      primitive: { topology: 'triangle-list' },
    });
  };
  try {
    const [splatPipe, tonePipe] = await Promise.all([
      pipe(SPLAT_WGSL, { format: ACC_FORMAT, blend: { color: ADD, alpha: ADD } }),
      pipe(TONE_WGSL, { format }),
    ]);
    await probePresent(device, format);
    return { adapter: adapterInfo(adapter), device, format, splatPipe, tonePipe };
  } catch (e) {
    device.destroy();
    throw e;
  }
}
