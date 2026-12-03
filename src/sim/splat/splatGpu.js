/**
 * WebGPU path of the Splat_Renderer (Req 21.1, 30.7, 30.8): the instance
 * storage buffer (one splatProject.js record per projected 3D Gaussian) and
 * the frame: one instanced draw of screen-space ellipse quads, added into an
 * rgba16float column-density target (signed, order-independent), then the
 * tone map onto the canvas; on the device and pipelines of splatGpuInit.js.
 * `frame(data, count, 'lobes')` draws Orbitals_Mode lobe records instead
 * (splatLobes.js) through the lobe pass of splatGpuLobes.js (task 21.5).
 *
 * The set-up runs before the canvas context is taken, so a failure leaves
 * the canvas free for the Canvas fallback. A lost device stops drawing and
 * calls `onLost` (the runtime fallback is the caller's, task 15.2).
 * @module sim/splat/splatGpu
 */
import { UNIFORM_BYTES } from '#sim/splat/splatShaders.js';
import { INST_FLOATS } from '#sim/splat/splatProject.js';
import { ACC_FORMAT, initGpu } from '#sim/splat/splatGpuInit.js';
import { createGpuLobes } from '#sim/splat/splatGpuLobes.js';

const S = { STORAGE: 0x80, COPY_DST: 0x08, UNIFORM: 0x40, RENDER: 0x10, BINDING: 0x04 };

/**
 * @param {HTMLCanvasElement} canvas
 * @param {any} gpu  `navigator.gpu`
 * @param {{ onLost?: (reason: string) => void }} o
 * @returns {Promise<{ adapter: object,
 *   frame: (data: Float32Array, count: number, kind?: 'density' | 'lobes') => boolean,
 *   resize: () => void, destroy: () => void, lost: () => boolean }>}  rejects with why WebGPU is unusable
 */
export async function createGpuSplat(canvas, gpu, o) {
  const pipes = await initGpu(gpu);
  const { adapter, device, format, splatPipe, tonePipe } = pipes;
  const ctx = canvas.getContext('webgpu');
  if (!ctx) {
    device.destroy();
    throw new Error('the canvas already has another context');
  }
  ctx.configure({ device, format, alphaMode: 'premultiplied' });

  const buf = (/** @type {number} */ size, /** @type {number} */ usage) =>
    device.createBuffer({ size, usage: usage | S.COPY_DST });
  const uni = buf(UNIFORM_BYTES, S.UNIFORM);
  const lobes = createGpuLobes(device, pipes, uni, canvas);
  let instCap = 1024;
  let inst = buf(instCap * INST_FLOATS * 4, S.STORAGE);
  /** @type {any} */ let acc = null;
  /** @type {any} */ let splatBind = null;
  /** @type {any} */ let toneBind = null;
  let isLost = false;
  device.addEventListener?.('uncapturederror', (/** @type {any} */ e) =>
    console.warn('[splat] WebGPU error:', e.error?.message ?? e),
  );
  device.lost.then((/** @type {any} */ info) => {
    isLost = true;
    if (info.reason !== 'destroyed') o.onLost?.(info.message || 'WebGPU device lost');
  });
  const bindSplat = () =>
    (splatBind = device.createBindGroup({
      layout: splatPipe.getBindGroupLayout(0),
      entries: [uni, inst].map((buffer, binding) => ({ binding, resource: { buffer } })),
    }));
  bindSplat();
  const ensureAcc = () => {
    const [w, h] = [Math.max(1, canvas.width), Math.max(1, canvas.height)];
    if (acc && acc.width === w && acc.height === h) return;
    acc?.destroy();
    acc = device.createTexture({ size: [w, h], format: ACC_FORMAT, usage: S.RENDER | S.BINDING });
    toneBind = device.createBindGroup({
      layout: tonePipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: acc.createView() }],
    });
  };
  const ensureInst = (/** @type {number} */ count) => {
    if (count <= instCap) return;
    while (instCap < count) instCap *= 2;
    inst.destroy();
    inst = buf(instCap * INST_FLOATS * 4, S.STORAGE);
    bindSplat();
  };
  const u = new Float32Array(UNIFORM_BYTES / 4);
  const pass = (/** @type {any} */ enc, /** @type {any} */ view) =>
    enc.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
  return {
    adapter,
    lost: () => isLost,
    frame(data, count, kind = 'density') {
      if (isLost) return false;
      u.set([Math.max(1, canvas.width), Math.max(1, canvas.height)]);
      device.queue.writeBuffer(uni, 0, u);
      const enc = device.createCommandEncoder();
      if (kind === 'lobes') {
        lobes.encode(enc, ctx.getCurrentTexture().createView(), data, count);
        device.queue.submit([enc.finish()]);
        return true;
      }
      ensureAcc();
      ensureInst(count);
      if (count) device.queue.writeBuffer(inst, 0, data, 0, count * INST_FLOATS);
      const p1 = pass(enc, acc.createView());
      if (count) {
        p1.setPipeline(splatPipe);
        p1.setBindGroup(0, splatBind);
        p1.draw(6, count);
      }
      p1.end();
      const p2 = pass(enc, ctx.getCurrentTexture().createView());
      p2.setPipeline(tonePipe);
      p2.setBindGroup(0, toneBind);
      p2.draw(3);
      p2.end();
      device.queue.submit([enc.finish()]);
      return true;
    },
    resize() {
      if (acc) ensureAcc(); // the targets of the modes drawn so far; the others size on first use
      lobes.resize();
    },
    destroy() {
      acc?.destroy();
      lobes.destroy();
      ctx.unconfigure();
      device.destroy();
    },
  };
}
