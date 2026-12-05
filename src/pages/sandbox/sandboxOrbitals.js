/**
 * Orbital cloud layer of the sandbox page (canvas-first-ui task 15.2,
 * Req 21.2, 21.6; design §11 "Renderer selection"). Each frame picks the
 * renderer of the orbital clouds with `chooseRenderer` (splatChoice.js): the
 * WebGPU Splat_Renderer where WebGPU works, else the splat Canvas fallback up
 * to `CANVAS_SPLAT_MAX_ATOMS` atoms, else the Canvas_Renderer's own glow.
 *
 * The clouds draw on their own canvas just behind #simCanvas
 * (sandboxOrbitalsCanvas.js), so the Canvas_Renderer still draws the grid,
 * bonds, atom cores and symbols, labels, Selection, Tethers and aim over
 * them, and picking (`pickAtom`) still runs on #simCanvas. A lost WebGPU
 * device hands the next frame to the Canvas path without a reload, and is
 * logged once. The illustrative label (Req 21.5) shows only while clouds are
 * drawn. Reads Snapshots, the drawn view and its Cloud_Mode and Lobe_Style.
 * @module pages/sandbox/sandboxOrbitals
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { lastView } from '#sim/renderPick.js';
import { renderSimulation } from '#sim/renderer.js';
import { createSplatRenderer } from '#sim/splat/splatRenderer.js';
import { mountLabel } from '#sim/splat/splatLabel.js';
import { chooseRenderer, drawsClouds, setSplatClouds } from '#sim/splat/splatChoice.js';
import { EMPTY_SNAPSHOT, drawLayer, layerCanvas } from '#pages/sandbox/sandboxOrbitalsCanvas.js';
import { showLayer } from '#pages/sandbox/sandboxOrbitalsCanvas.js';

/** @typedef {import('#pages/sandbox/sandboxOrbitalsCanvas.js').Layer} Layer */
/**
 * @typedef {object} OrbitalLayerOptions
 * @property {HTMLCanvasElement} sim  the Canvas_Renderer's canvas (#simCanvas)
 * @property {typeof createSplatRenderer} [create]
 * @property {() => void} [render]  the Canvas_Renderer frame (default `renderSimulation`)
 * @property {() => any} [snapshot]  the newest decoded Snapshot (default the Sim_Worker's)
 * @property {() => any} [view]  the view the frame drew (default `lastView`)
 * @property {() => string | undefined} [cloudMode]  the Cloud_Mode (default `SimState.view.cloudMode`)
 * @property {() => string | undefined} [lobeStyle]  the Lobe_Style (default `SimState.view.lobeStyle`)
 * @property {any} [gpu]  inject or, with undefined, hide `navigator.gpu`
 * @property {(msg: string) => void} [log]  the one device-loss message (default console.warn)
 */

/** Destroy a layer's renderer and remove its canvas. @param {Layer | null} l */
const drop = (l) => {
  l?.r.destroy();
  l?.c.remove();
};

/** @param {OrbitalLayerOptions} o */
export function createOrbitalLayer(o) {
  const { sim, create = createSplatRenderer, render = renderSimulation } = o;
  const snapshot = o.snapshot ?? (() => bridge.client?.latest() ?? null);
  const view = o.view ?? lastView;
  const log = o.log ?? ((/** @type {string} */ m) => console.warn(m));
  const mode = o.cloudMode ?? (() => /** @type {any} */ (SimState.view)?.cloudMode);
  const style = o.lobeStyle ?? (() => /** @type {any} */ (SimState.view)?.lobeStyle);
  const base = { label: false, ...('gpu' in o ? { gpu: o.gpu } : {}) };
  /** @type {Layer | null} */ let gpu = null;
  /** @type {Layer | null} */ let cpu = null;
  /** @type {import('#sim/splat/splatChoice.js').RendererKind} */ let kind = 'canvas';
  /** @type {(() => void) | null} */ let unlabel = null;
  let lost = '';
  let drawn = 0;
  let gone = false;
  const make = async (/** @type {object} */ extra) => {
    const c = layerCanvas(sim);
    const l = { r: await create(c, { ...base, ...extra }), c };
    if (!gone) return l;
    drop(l);
    return null;
  };
  /** The WebGPU device was lost: drop it, log once, and build the splat Canvas fallback. */
  const onLost = (/** @type {string} */ reason) => {
    if (lost || !gpu) return;
    lost = reason || 'WebGPU device lost';
    log(`[qas] orbital clouds: ${lost}; switched to the Canvas renderer`);
    drop(gpu);
    gpu = null;
    ready = ready.then(() => make({ gpu: undefined, quiet: true })).then((l) => void (cpu = l));
  };
  let ready = make({ onLost }).then((l) => {
    if (l?.r.supported) gpu = l;
    else cpu = l;
  });
  const layerOf = (/** @type {string} */ k) =>
    k === 'webgpu' ? gpu : k === 'splat-canvas' ? cpu : null;

  /** This frame's renderer: `chooseRenderer`, with the splat Canvas fallback once it exists. */
  function select() {
    const why = gpu?.r.lost();
    if (why) onLost(why);
    let k = chooseRenderer({
      gpuSupported: Boolean(gpu),
      atomCount: SimState.atoms.length,
      userToggle: SimState.showGaussian,
    });
    if (k === 'splat-canvas' && !cpu) k = 'canvas';
    if (k !== kind) {
      showLayer([gpu, cpu], layerOf(k));
      if (drawsClouds(k)) unlabel ??= mountLabel(sim);
      else {
        unlabel?.();
        unlabel = null;
      }
      kind = k;
    }
    setSplatClouds(drawsClouds(k));
    return k;
  }

  return {
    /** Settles once the renderer (or, after a loss, the splat Canvas fallback) is built. */
    ready: () => ready,
    select,
    /** One page frame: select, the Canvas_Renderer, then the clouds of the same Snapshot. */
    frame() {
      const k = select();
      const l = layerOf(k);
      const snap = l ? (snapshot() ?? EMPTY_SNAPSHOT) : null;
      render();
      drawn = l ? drawLayer(l, sim, snap, view(), mode(), style()) : 0;
      return k;
    },
    /** What draws the clouds, why, and the instances of the last frame. */
    state: () => ({
      kind,
      gpu: gpu ? { adapter: gpu.r.adapter } : null,
      fallback: cpu ? { reason: lost || cpu.r.reason } : null,
      lost,
      drawn,
    }),
    destroy() {
      gone = true;
      [gpu, cpu].forEach(drop);
      [gpu, cpu, kind] = [null, null, 'canvas'];
      unlabel?.();
      unlabel = null;
      setSplatClouds(false);
    },
  };
}

/** @type {ReturnType<typeof createOrbitalLayer> | null} */
let page = null;
/** Mount the page's orbital layer behind #simCanvas (sandbox-view.js, at boot). */
export function mountOrbitals() {
  const sim = document.getElementById('simCanvas');
  if (!page && sim instanceof HTMLCanvasElement) page = createOrbitalLayer({ sim });
  return page;
}
/** The page's orbital layer, or null before `mountOrbitals` (live checks read `state()`). */
export const pageOrbitals = () => page;
