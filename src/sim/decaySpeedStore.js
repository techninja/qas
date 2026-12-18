/**
 * The Decay_Speed_Control's shared state (subatomic-expansion task 13.5;
 * Req 42.7; design Component 24, OD19): the mode, the factor, the scene's own
 * factor and the shortest Decaying_Nuclide that every mount of
 * `decaySpeedControl.js` draws, its subscribers, and the load default of each
 * client epoch. `decaySpeedState.js` talks to the worker (the Commands and
 * the Auto loop) over this state and re-exports its view.
 *
 * - *Load (OD19).* A new epoch of the client (a load, a reset, a clear)
 *   selects `scene` for a scene with its own clock (the catalog `decayClock`
 *   record), sending nothing, and `auto` otherwise: atom_builder, or a
 *   chemistry scene once the layer is turned on. The mode is not persisted.
 *
 * The state is one object, changed in place, so both modules read the same.
 * Nothing here calls the kernel or the worker.
 * @module sim/decaySpeedStore
 */
import SimState from '#store/SimState.js';
import { getExperiment } from '#data/experimentCatalog.js';
import { bridge } from '#sim/wasmBridgeState.js';

/** @typedef {import('#sim/decaySpeed.js').SpeedView} SpeedView */
const fresh = () => ({
  /** @type {import('#sim/decaySpeed.js').SpeedMode} */ mode: 'auto',
  /** @type {number | null} */ factor: null,
  /** @type {number | null} */ sceneFactor: null,
  /** @type {import('#sim/decaySpeed.js').ShortestNuclide | null} */ shortest: null,
  epoch: -1,
  /** @type {boolean | null} */ layer: null,
  sig: '',
  at: -Infinity,
  busy: false,
  sending: false,
  /** Placements that sent their Auto_Clock (task 15.1): a read asked before one is dropped. */
  placed: 0,
});
/** The shared state: the view's fields, the epoch, and the Auto loop's bookkeeping. */
export const state = fresh();
/** @type {Set<(v: SpeedView) => void>} */
const listeners = new Set();

/** The state the control draws. @returns {SpeedView} */
export const speedView = () => ({
  mode: state.mode,
  factor: state.factor,
  sceneFactor: state.sceneFactor,
  shortest: state.shortest,
});

/** Run `fn` after every change; returns the unsubscribe. @param {(v: SpeedView) => void} fn */
export function subscribe(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
/** Tell every subscriber the new view. */
export function notify() {
  const v = speedView();
  for (const fn of listeners) fn(v);
}

/** Forget everything, as a page load does (tests). */
export function forgetDecaySpeed() {
  Object.assign(state, fresh());
  notify();
}

const epochOf = (/** @type {any} */ c) => (typeof c?.epoch === 'function' ? c.epoch() : 0);
/** A reply to a request made in `epoch` still applies: no load or reset since. */
export const current = (/** @type {number} */ epoch) =>
  state.epoch === epoch && epochOf(bridge.client) === epoch;

/** A new epoch: the OD19 default of the scene `SimState.activeExperiment` names. */
function loaded(/** @type {number} */ epoch) {
  const own = Number(getExperiment(String(SimState.activeExperiment ?? ''))?.decayClock?.scale);
  const scene = own > 0 ? own : null;
  Object.assign(state, fresh(), {
    epoch,
    mode: scene ? 'scene' : 'auto',
    sceneFactor: scene,
    factor: scene,
  });
  notify();
}

/** The client, its epoch checked: a new one resets the mode first. */
export function client() {
  const c = bridge.client;
  if (typeof c?.request !== 'function') return null;
  const epoch = epochOf(c);
  if (epoch !== state.epoch) loaded(epoch);
  return c;
}
