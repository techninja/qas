/**
 * Dev-only Splat_Renderer overlay for live checks (task 15.1). Not wired into
 * the page (renderer selection is task 15.2); from the console:
 *
 *   const dev = await (await import('/sim/splat/splatDev.js')).mountSplatDev();
 *   dev.renderer.kind;  dev.stats();  dev.stop();
 *
 * It stacks a canvas over #simCanvas (no pointer events), draws the newest
 * Snapshot with the last built view on every animation frame, and turns the
 * Canvas_Renderer's own orbital glow off while mounted so the clouds are not
 * drawn twice; `solo: true` also hides the Canvas_Renderer, to see the clouds
 * alone. It reads Snapshots only; it never steps the sim.
 * @module sim/splat/splatDev
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { lastView } from '#sim/renderPick.js';
import { createSplatRenderer } from '#sim/splat/splatRenderer.js';

/**
 * @param {import('#sim/splat/splatRenderer.js').SplatRendererOptions &
 *   { solo?: boolean, lobeStyle?: string }} [opts]  lobeStyle: the Lobe_Style drawn (task 25.1)
 */
export async function mountSplatDev(opts = {}) {
  const sim = /** @type {HTMLCanvasElement | null} */ (document.getElementById('simCanvas'));
  if (!sim?.parentElement) throw new Error('mountSplatDev: no #simCanvas');
  const c = document.createElement('canvas');
  c.id = 'splatDevCanvas';
  Object.assign(c.style, { position: 'absolute', pointerEvents: 'none', zIndex: '1' });
  const fit = () => {
    Object.assign(c.style, { left: `${sim.offsetLeft}px`, top: `${sim.offsetTop}px` });
    if (c.width !== sim.width || c.height !== sim.height)
      [c.width, c.height] = [sim.width, sim.height];
  };
  fit();
  sim.after(c);
  const renderer = await createSplatRenderer(c, opts);
  const glow = [SimState.showGaussian, SimState.showMonteCarlo];
  SimState.showGaussian = SimState.showMonteCarlo = false;
  const seen = sim.style.visibility;
  if (opts.solo) sim.style.visibility = 'hidden';
  const st = { frames: 0, drawMs: 0, instances: 0, t0: performance.now() };
  let raf = 0;
  const tick = () => {
    fit();
    const snap = bridge.client?.latest();
    const view = lastView();
    if (snap && view) {
      const t = performance.now();
      st.instances = renderer.draw(snap, view, undefined, opts.lobeStyle);
      st.drawMs += performance.now() - t;
      st.frames++;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return {
    renderer,
    /** Frames drawn, fps and mean CPU ms per draw since the mount or the last reset. */
    stats: () => {
      const s = (performance.now() - st.t0) / 1000;
      const { frames, instances } = st;
      return { frames, fps: frames / s, cpuMs: frames ? st.drawMs / frames : 0, instances };
    },
    reset: () => Object.assign(st, { frames: 0, drawMs: 0, t0: performance.now() }),
    stop() {
      cancelAnimationFrame(raf);
      renderer.destroy();
      c.remove();
      [SimState.showGaussian, SimState.showMonteCarlo] = glow;
      sim.style.visibility = seen;
    },
  };
}
