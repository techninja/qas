/**
 * The scenes of the audio feedback clips (`audioClips.js`, canvas-first-ui
 * task 17.6), recorded in node: the vendored Wasm kernel under the
 * Sim_Worker core (`simCore.js`), one kernel frame per 1/60 s as the worker
 * steps at 1× speed (`simWorkerLoop.js` BASE_RATE), and one Snapshot per
 * frame (the page sounds the newest Snapshot once per display frame). Each
 * clip also carries the view the page draws right after the load (the 2D
 * whole-box view fitted to the canvas, as `experimentSync.js` fits it), so
 * the Audio_Engine pans and attenuates events as it does in the sandbox.
 * Each Snapshot's Radiation_Delivery (its Particle_Births and Decay_Events,
 * task 13.1) is kept beside it, the deliveries the worker would post, so
 * the radiation review clip superheavy-chain (`audioClipsRadiation.js`,
 * subatomic-expansion task 13.16) is recorded here like any scene.
 * @module scripts/diag/audioClipsScenes
 */
import { readFileSync } from 'node:fs';
import * as kernel from '../../src/vendor/wasm-kernel/wasm_kernel.js';
import SimState from '#store/SimState.js';
import { createSimCore } from '#sim/simCore.js';
import { decodeSnapshot } from '#sim/simProtocol.js';
import { buildView } from '#sim/renderView.js';
import { createHandDrag } from './audioClipsHand.js';
import { TOUR_SECONDS } from './audioClipsTour.js';

/** Snapshots (display frames) per second. */
export const FPS = 60;
/** The canvas the pan view is fitted to (the Reference_Device viewport), px. */
export const CANVAS = Object.freeze({ width: 1024, height: 768 });

const wasm = new URL('../../src/vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url);
const memory = kernel.initSync({ module: readFileSync(wasm) }).memory;

/**
 * The clips: file name, catalog scene, length (s), whether the scene's own
 * ignition is armed (the Lab_Gallery's run), and an optional pointer driver;
 * the periodic-table tour has no scene (`audioClipsTour.js`, task 26.7).
 */
export const CLIPS = Object.freeze([
  { name: 'knallgas-ignition', scene: 'knallgas', seconds: 10, autoSpark: true },
  { name: 'water-liquid-ambience', scene: 'water_liquid', seconds: 8, autoSpark: false },
  { name: 'force-hand-bond-break', scene: 'mol_hcl', seconds: 8, autoSpark: false, hand: true },
  { name: 'periodic-table-tour', scene: null, seconds: TOUR_SECONDS, tour: true },
]);

/**
 * The drawn view's parts the Audio_Engine reads (`audioPan.js` PanView),
 * for a scene box: the 2D whole-box view, no Selection.
 * @param {number[]} box  [W, H, D] pm
 */
export function panView(box) {
  const [W, H, D] = box;
  const pxPerPm = Math.min(CANVAS.width / W, CANVAS.height / H) * 0.92;
  Object.assign(SimState, { domainW: W, domainH: H, domainDepth: D, pxPerPm });
  Object.assign(SimState, { atoms: [], bonds: [], selectedAtomId: null });
  SimState.selectedMoleculeIds = new Set();
  SimState.view = { mode: 'ortho', locality: 1 };
  const v = buildView(CANVAS);
  return { xf: v.xf, center: v.center, box: v.box, radius: v.radius, slab: v.slab, ppm: v.scale };
}

/**
 * Record one clip's Snapshots: the load's, then one per stepped frame.
 * @param {(typeof CLIPS)[number]} clip
 * @returns {{ clip: any, meta: any, view: any, frames: number, offsets: number[],
 *   data: Float64Array, hand: Record<string, any> | null, fracs: number[] | null,
 *   formed: number, broken: number, deliveries: { i: number, d: any }[] }}  `fracs`: the
 *   held Trap's |F|/cap by frame; `deliveries`: each Snapshot `i`'s Radiation_Delivery, where
 *   it has one (none while the Subatomic_Layer is off)
 */
export function recordClip(clip) {
  const core = createSimCore(kernel, () => memory);
  let meta = null;
  const load = { type: 'loadScene', id: clip.scene, idBase: 1, autoSpark: clip.autoSpark };
  core.submit(load, (r) => (meta = r?.ok ? r.meta : null));
  if (!meta) throw new Error(`scene ${clip.scene} did not load`);
  const view = panView([meta.width_pm, meta.height_pm, meta.depth_pm]);
  const drag = clip.hand ? createHandDrag({ fps: FPS, ppm: view.ppm }) : null;
  const frames = Math.round(clip.seconds * FPS);
  /** @type {Float64Array[]} */
  const bufs = [];
  /** @type {{ i: number, d: any }[]} */
  const deliveries = [];
  const take = () => {
    const { len, fill, tracks } = core.snapshot();
    const b = new Float64Array(len);
    fill(b);
    if (tracks) deliveries.push({ i: bufs.length, d: tracks });
    bufs.push(b);
    return decodeSnapshot(b);
  };
  let last = take();
  const submit = (/** @type {any} */ cmd) => core.submit(cmd);
  for (let f = 1; f < frames; f++) {
    drag?.before(f, last, submit);
    core.stepOnce();
    last = take();
  }
  const offsets = [0];
  for (const b of bufs) offsets.push(offsets[offsets.length - 1] + b.length);
  const data = new Float64Array(offsets[offsets.length - 1]);
  bufs.forEach((b, i) => data.set(b, offsets[i]));
  const { formed, broken } = last;
  const hand = drag?.log ?? null;
  return {
    clip,
    meta,
    view,
    frames,
    offsets,
    data,
    hand,
    fracs: drag?.fracs ?? null,
    formed,
    broken,
    deliveries,
  };
}
