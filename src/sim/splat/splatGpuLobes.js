/**
 * Orbitals_Mode lobe pass of the WebGPU Splat_Renderer (canvas-first-ui task
 * 21.5, design §23; full mixtures since task 23.1, design §24; shaders:
 * splatLobeShaders.js): the lobe part record buffer and the packed Gaussian
 * buffer the fragment loops over (splatLobes.js, splatLobePack.js; each
 * record holds its run's offset and count), the `tint` (additive), `lobe`
 * and `minus` (max-blend, task 23.3) rgba16float targets at the canvas
 * size, and the frame: one instanced draw of the part quads into the three
 * targets, then the lobe tone pass onto the canvas. The buffers grow by doubling and are reused, so a
 * steady scene allocates nothing per frame; the Gaussian count is capped by
 * the record builder (`MAX_LOBE_GAUSSIANS`).
 * @module sim/splat/splatGpuLobes
 */
import { LOBE_FLOATS, LOBE_GAUSS_FLOATS } from '#sim/splat/splatLobes.js';
import { ACC_FORMAT } from '#sim/splat/splatGpuInit.js';

const S = { STORAGE: 0x80, COPY_DST: 0x08, RENDER: 0x10, BINDING: 0x04 };

/**
 * @param {any} device @param {{ lobePipe: any, lobeTonePipe: any }} pipes
 * @param {any} uni  the uniform buffer (canvas size), written by the caller
 * @param {HTMLCanvasElement} canvas
 */
export function createGpuLobes(device, pipes, uni, canvas) {
  const cap = [512, 4096];
  const floats = [LOBE_FLOATS, LOBE_GAUSS_FLOATS];
  /** @type {any[]} */ const bufs = [null, null];
  /** @type {any} */ let bind = null;
  /** @type {any[]} */ let tex = [];
  /** @type {any} */ let toneBind = null;
  /** Buffers for `n` records and `g` Gaussians. @param {number} n @param {number} g */
  const ensureBufs = (n, g) => {
    let changed = false;
    [n, g].forEach((need, i) => {
      if (bufs[i] && need <= cap[i]) return;
      while (cap[i] < need) cap[i] *= 2;
      bufs[i]?.destroy();
      bufs[i] = device.createBuffer({
        size: cap[i] * floats[i] * 4,
        usage: S.STORAGE | S.COPY_DST,
      });
      changed = true;
    });
    if (changed)
      bind = device.createBindGroup({
        layout: pipes.lobePipe.getBindGroupLayout(0),
        entries: [uni, ...bufs].map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
  };
  const ensureTex = () => {
    const [w, h] = [Math.max(1, canvas.width), Math.max(1, canvas.height)];
    if (tex[0] && tex[0].width === w && tex[0].height === h) return;
    tex.forEach((t) => t.destroy());
    tex = [0, 1, 2].map(() =>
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
     * @param {{ gauss: Float32Array, gaussCount: number }} g  the parts' packed Gaussians
     */
    encode(enc, out, data, count, g) {
      ensureTex();
      ensureBufs(count, g.gaussCount);
      if (count) {
        device.queue.writeBuffer(bufs[0], 0, data, 0, count * LOBE_FLOATS);
        device.queue.writeBuffer(bufs[1], 0, g.gauss, 0, g.gaussCount * LOBE_GAUSS_FLOATS);
      }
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
      bufs.forEach((b) => b?.destroy());
    },
  };
}
