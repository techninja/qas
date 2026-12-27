/**
 * The Radioactive_Source's page state (subatomic-expansion task 3.13; Req
 * 17.4, 17.8; design Component 10): the armed source kind, the placed
 * sources, the beam aim in progress, and the emission that sends each source's
 * particles to the Sim_Worker. The kinds, the schedule, and each emission's
 * particle are `#sim/radiationSources.js`.
 *
 * - Armed kind: α at first; the source palette arms another
 *   (`sandboxFieldRadiationPalette.js`). A placed source keeps its kind.
 * - Sources: at most MAX_SOURCES; a further one replaces the oldest. A tap on
 *   a drawn source removes it, and the palette's stop control removes them
 *   all. A scene load, reset, or clear (a new Snapshot epoch) removes them
 *   and numbers the next from 1 again. A source's seed is its number and the
 *   loaded scene (`sourceSeed`, task 3.16), so its random emission times
 *   (`radiationSchedule.js`) repeat when the same steps are taken again.
 * - Emission (`emitSources`, once per new Snapshot of a layer-on scene): each
 *   source's due particles go as `particle` Commands (a Neutron_Source kind's
 *   as one `emitNucleon` burst, task 3.32), fire-and-forget, so the
 *   worker applies each at its next frame boundary and logs it frame-stamped,
 *   and the CLI, the Wasm_Build, and the Sim_Worker replay the same session
 *   bit for bit. A paused run publishes no Snapshot and emits nothing.
 * SOURCE_EVENT on the document tells the palette and the Mode_Chip.
 * @module pages/sandbox/sandboxFieldRadiationSource
 */
import SimState from '#store/SimState.js';
import { MAX_SOURCES, emission, sourceKind } from '#sim/radiationSources.js';
import { dueEmissions, sceneKey, sourceSeed } from '#sim/radiationSchedule.js';
import { nucleonEmission } from '#sim/radiationNucleons.js';

/** Fired on the document when the armed kind or the sources change; detail: the state. */
export const SOURCE_EVENT = 'sourcechange';

/** @typedef {import('#sim/radiationSources.js').Source & { at: number }} PlacedSource  `at`: last emission, ms */
/** @typedef {{ p0: { x: number, y: number }, p: { x: number, y: number } }} BeamAim  canvas px */

const state = {
  kind: 'alpha',
  /** @type {PlacedSource[]} */
  list: [],
  nextId: 1,
  /** @type {BeamAim | null} */
  aim: null,
};

/** Tell the palette and the Mode_Chip. @param {Document | undefined} doc */
function changed(doc) {
  doc?.dispatchEvent(new CustomEvent(SOURCE_EVENT, { detail: { kind: state.kind } }));
}

/** The armed kind. @returns {import('#sim/radiationSources.js').SourceKind} */
export const armedSource = () => /** @type {any} */ (sourceKind(state.kind));

/**
 * Arm the kind `key` (a SOURCE_KINDS key).
 * @param {string} key @param {Document} [doc]
 * @returns {boolean} false, with nothing changed, for an unknown key
 */
export function chooseSourceKind(key, doc = globalThis.document) {
  if (!sourceKind(key)) return false;
  state.kind = key;
  changed(doc);
  return true;
}

/** The placed sources, oldest first (read only). @returns {readonly PlacedSource[]} */
export const sources = () => state.list;

/**
 * Place a source of the armed kind at `at` (box pm), emitting along the unit
 * `dir` (a beam) or isotropically (null), from frame `frame` on.
 * @param {{ x: number, y: number, z: number }} at @param {[number, number, number] | null} dir
 * @param {number} frame @param {Document} [doc]
 */
export function placeSource(at, dir, frame, doc = globalThis.document) {
  const id = state.nextId++;
  const { x, y, z } = at;
  const seed = sourceSeed(id, sceneKey(String(SimState.activeExperiment ?? '')));
  /** @type {PlacedSource} */
  const s = { id, seed, kind: state.kind, x, y, z, dir, f0: frame, n: 0, at: 0 };
  state.list.push(s);
  if (state.list.length > MAX_SOURCES) state.list.shift();
  changed(doc);
  return s;
}

/** Remove the source `id`. @param {number} id @param {Document} [doc] */
export function removeSource(id, doc = globalThis.document) {
  const i = state.list.findIndex((s) => s.id === id);
  if (i < 0) return false;
  state.list.splice(i, 1);
  changed(doc);
  return true;
}

/** The stop control: remove every source. @param {Document} [doc] */
export function stopSources(doc = globalThis.document) {
  state.list.length = 0;
  changed(doc);
}

/** A new scene: no source, no aim, and the next source is number 1. @param {Document} [doc] */
export function clearSources(doc = globalThis.document) {
  state.aim = null;
  state.nextId = 1;
  if (state.list.length) stopSources(doc);
}

/** The beam aim in progress (canvas px), or null. */
export const sourceAim = () => state.aim;
/** Start, move, or end (null) the beam aim. @param {BeamAim | null} a */
export const setSourceAim = (a) => void (state.aim = a);

/**
 * Send every source's due emissions at Snapshot frame `frame` in a box of
 * depth `depth` (pm) through `send`: a decay kind's as one `particle`
 * Command each, a nucleon kind's (task 3.32) as one `emitNucleon` Command
 * with the count, whose energies and isotropic directions the kernel draws.
 * @param {number} frame @param {number} depth
 * @param {(args: object, type?: string) => unknown} send  the Command's arguments and type ('particle' when absent)
 * @param {number} [now]  ms, the emission time a source's pulse is drawn from
 * @returns {number} the particles sent
 */
export function emitSources(frame, depth, send, now = performance.now()) {
  let sent = 0;
  for (const s of state.list) {
    const { emit, skip } = dueEmissions(s, frame);
    s.n += skip;
    const k = sourceKind(s.kind);
    if (!k?.spectrum) for (let i = 0; i < emit; i++) send(emission(s, s.n++, depth));
    else if (emit) {
      send(nucleonEmission(s, k, emit), 'emitNucleon');
      s.n += emit;
    }
    if (emit) s.at = now;
    sent += emit;
  }
  return sent;
}
