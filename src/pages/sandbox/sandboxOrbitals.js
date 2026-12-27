/**
 * Orbital cloud layer of the sandbox page (canvas-first-ui task 15.2, Req 21.2, 21.6; design §11
 * "Renderer selection"). Each frame picks the renderer of the orbital clouds with `chooseRenderer`
 * (splatChoice.js): the WebGPU Splat_Renderer where WebGPU works, else the splat Canvas fallback
 * up to `CANVAS_SPLAT_MAX_ATOMS` atoms, and above it, while its budget holds, the Canvas_LOD:
 * clouds for the nearest atoms and the plain glow for the rest (task 31.3, sandboxOrbitalsLod.js);
 * else the Canvas_Renderer's own glow. The clouds draw on their own canvas just behind #simCanvas
 * (sandboxOrbitalsCanvas.js), so the Canvas_Renderer still draws the grid, bonds, atom cores and
 * symbols, labels, Selection, Tethers and aim over them, and picking (`pickAtom`) still runs on
 * #simCanvas. A lost WebGPU device hands the next frame to the Canvas path without a reload. The
 * loss, the first fall to the plain glow by atom count, and the Canvas_LOD going over its budget
 * are each logged (Req 41.6, splatGlowNote.js); `state()` feeds the Renderer_Readout (task 31.1,
 * splatStatus.js), and `canDrawClouds()` the Cloud_Mode controls (task 31.2, splatCloudGate.js).
 * The illustrative label (Req 21.5) shows only with clouds.
 * @module pages/sandbox/sandboxOrbitals
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { lastView } from '#sim/renderPick.js';
import { renderSimulation } from '#sim/renderer.js';
import { chamberView } from '#sim/rendererTracks.js';
import { createSplatRenderer } from '#sim/splat/splatRenderer.js';
import { glowNoteOnce, lodGlowNote } from '#sim/splat/splatGlowNote.js';
import { canDrawClouds } from '#sim/splat/splatCloudGate.js';
import { CANVAS_SPLAT_MAX_ATOMS, chooseRenderer, drawsClouds } from '#sim/splat/splatChoice.js';
import { setSplatClouds } from '#sim/splat/splatChoice.js';
import { EMPTY_SNAPSHOT, drawLayer, layerCanvas } from '#pages/sandbox/sandboxOrbitalsCanvas.js';
import { dropLayer as drop, showLayer, toggleLabel } from '#pages/sandbox/sandboxOrbitalsCanvas.js';
import { createCanvasLod } from '#pages/sandbox/sandboxOrbitalsLod.js';

/** @typedef {import('#pages/sandbox/sandboxOrbitalsCanvas.js').Layer} Layer */
/** @typedef {import('#pages/sandbox/sandboxOrbitalsCanvas.js').OrbitalLayerOptions} OrbitalLayerOptions */

/** @param {OrbitalLayerOptions} o */
export function createOrbitalLayer(o) {
  const { sim, create = createSplatRenderer, render = renderSimulation } = o;
  const snapshot = o.snapshot ?? (() => bridge.client?.latest() ?? null);
  const view = o.view ?? lastView;
  const log = o.log ?? ((/** @type {string} */ m) => console.warn(m));
  const mode = o.cloudMode ?? (() => /** @type {any} */ (SimState.view)?.cloudMode);
  const style = o.lobeStyle ?? (() => /** @type {any} */ (SimState.view)?.lobeStyle);
  const base = { label: false, ...('gpu' in o ? { gpu: o.gpu } : {}) };
  const api = Boolean('gpu' in base ? base.gpu : globalThis.navigator?.gpu);
  const secure = globalThis.isSecureContext !== false;
  const isolated = globalThis.crossOriginIsolated === true; // the SharedArrayBuffer Snapshots
  const seen = { atoms: 0, splats: true, max: CANVAS_SPLAT_MAX_ATOMS, api, secure, isolated };
  const note = glowNoteOnce(log);
  const onOver = () => log(lodGlowNote(state()));
  const lod = createCanvasLod({ mode, view, budget: o.lodBudget, onOver });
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
  /** The Renderer_Readout's `OrbitalState` (splatStatus.js): kind, WebGPU, atoms, and the LOD. */
  const state = () => ({
    kind,
    gpu: gpu ? { adapter: gpu.r.adapter } : null,
    fallback: cpu ? { reason: lost || cpu.r.reason } : null,
    lost,
    drawn,
    ...seen,
    ...lod.state(),
  });

  /** This frame's renderer: `chooseRenderer`, with the splat Canvas fallback once it exists. */
  function select() {
    const why = gpu?.r.lost();
    if (why) onLost(why);
    Object.assign(seen, { atoms: SimState.atoms.length, splats: Boolean(SimState.showGaussian) });
    let k = chooseRenderer({
      gpuSupported: Boolean(gpu),
      atomCount: seen.atoms,
      userToggle: seen.splats && !chamberView(), // no clouds in the Cloud_Chamber_View (3.28)
      lod: lod.allowed(),
    });
    if (k === 'splat-canvas' && !cpu) k = 'canvas';
    if (k !== kind) {
      showLayer([gpu, cpu], layerOf(k));
      unlabel = toggleLabel(sim, drawsClouds(k), unlabel);
      kind = k;
    }
    const over = k === 'splat-canvas' && seen.atoms > seen.max; // the Canvas_LOD: its set only
    setSplatClouds(drawsClouds(k), lod.pick(over, seen.max));
    if (k === 'canvas') note(state); // once, on the first fall to the glow by atom count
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
      const v = lod.view(view());
      drawn = l ? lod.time(() => drawLayer(l, sim, snap, v, mode(), style())) : 0;
      return k;
    },
    state,
    /** Whether the active renderer can draw clouds, the toggle aside (Req 41.2, 41.3). */
    canDrawClouds: () => canDrawClouds(state()),
    destroy() {
      gone = true;
      [gpu, cpu].forEach(drop);
      [gpu, cpu, kind] = [null, null, 'canvas'];
      unlabel = toggleLabel(sim, false, unlabel);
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
