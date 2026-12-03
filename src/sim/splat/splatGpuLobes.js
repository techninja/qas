/**
 * Orbitals_Mode lobe pass of the WebGPU Splat_Renderer (canvas-first-ui task
 * 21.5, design §23; shaders: splatLobeShaders.js): the lobe record buffer
 * (splatLobes.js), the `tint` (additive) and `lobe` (max-blend) rgba16float
 * targets at the canvas size, and the frame: one instanced draw of the lobe
 * quads into both targets, then the lobe tone pass onto the canvas.
 * @module sim/splat/splatGpuLobes
 */
import { LOBE_FLOATS } from '#sim/splat/splatLobes.js';
import { ACC_FORMAT } from '#sim/splat/splatGpuInit.js';

const S = { STORAGE: 0x80, COPY_DST: 0x08, RENDER: 0x10, BINDING: 0x04 };

/**
 * @param {any} device @param {{ lobePipe: any, lobeTonePipe: any }} pipes
 * @param {any} uni  the uniform buffer (canvas size), written by the caller
 * @param {HTMLCanvasElement} canvas
 */
export function createGpuLobes(device, pipes, uni, canvas) {
  let cap = 512;
  /** @type {any} */ let buf = null;
  /** @type {any} */ let bind = null;
  /** @type {any[]} */ let tex = [];
  /** @type {any} */ let toneBind = null;
  const ensureBuf = (/** @type {number} */ count) => {
    if (buf && count <= cap) return;
    while (cap < count) cap *= 2;
    buf?.destroy();
    buf = device.createBuffer({ size: cap * LOBE_FLOATS * 4, usage: S.STORAGE | S.COPY_DST });
    bind = device.createBindGroup({
      layout: pipes.lobePipe.getBindGroupLayout(0),
      entries: [uni, buf].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
  };
  const ensureTex = () => {
    const [w, h] = [Math.max(1, canvas.width), Math.max(1, canvas.height)];
    if (tex[0] && tex[0].width === w && tex[0].height === h) return;
    tex.forEach((t) => t.destroy());
    tex = [0, 1].map(() =>
      device.createTexture({ size: [w, h], format: ACC_FORMAT, usage: S.RENDER | S.BINDING }),
    );
    toneBind = device.createBindGroup({
      layout: pipes.lobeTonePipe.getBindGroupLayout(0),
      entries: tex.map((t, binding) => ({ binding, resource: t.createView() })),
    });
  };
  const clear = (/** @type {any} */ view) => ({
    view,
    loadOp: 'clear',
    storeOp: 'store',
    clearValue: [0, 0, 0, 0],
  });
  return {
    resize: ensureTex,
    /**
     * Encode the lobe pass and its tone pass onto `out` (the canvas texture view).
     * @param {any} enc @param {any} out @param {Float32Array} data @param {number} count
     */
    encode(enc, out, data, count) {
      ensureTex();
      ensureBuf(count);
      if (count) device.queue.writeBuffer(buf, 0, data, 0, count * LOBE_FLOATS);
      const p1 = enc.beginRenderPass({ colorAttachments: tex.map((t) => clear(t.createView())) });
      if (count) {
        p1.setPipeline(pipes.lobePipe);
        p1.setBindGroup(0, bind);
        p1.draw(6, count);
      }
      p1.end();
      const p2 = enc.beginRenderPass({ colorAttachments: [clear(out)] });
      p2.setPipeline(pipes.lobeTonePipe);
      p2.setBindGroup(0, toneBind);
      p2.draw(3);
      p2.end();
    },
    destroy() {
      tex.forEach((t) => t.destroy());
      buf?.destroy();
    },
  };
}
