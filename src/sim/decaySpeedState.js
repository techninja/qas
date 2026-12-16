/**
 * The Decay_Speed_Control's state and its Auto_Clock (subatomic-expansion
 * task 13.5; Req 42.2–42.5, 42.7; design Component 24, OD19), shared by
 * every mount of `decaySpeedControl.js`: the Inspector's and the
 * Radiation_Analysis header's (task 13.17).
 *
 * - *Mode.* `scene` (the loaded scene's own Decay_Clock, the catalog
 *   `decayClock` record), `fixed` (a preset) or `auto`. Each choice sends
 *   one `decayScale` Command, which the Sim_Worker applies at its next frame
 *   boundary and logs with its frame, so a session replays on the CLI.
 * - *Load (OD19).* A new epoch of the client (a load, a reset, a clear)
 *   selects `scene` for a scene with its own clock, sending nothing, and
 *   `auto` otherwise: atom_builder, or a chemistry scene once the layer is
 *   turned on. The mode is not persisted.
 * - *Auto.* While the layer is on, each Snapshot may ask the worker's
 *   `decayInfo` read: once a second, or after 250 ms when the nuclides in
 *   the Snapshot changed. With a shortest Decaying_Nuclide present and the
 *   factor outside a factor of 2 of its Auto_Clock, it sends the Auto_Clock;
 *   with none present it keeps the factor. One read is in flight at a time
 *   and none while a `decayScale` is, and a reply from an older epoch is
 *   dropped, so one change sends one Command.
 *
 * Nothing here calls the kernel; `bindDecaySpeed` runs the Snapshot hook.
 * @module sim/decaySpeedState
 */
import SimState from '#store/SimState.js';
import { getExperiment } from '#data/experimentCatalog.js';
import { COMP_STRIDE } from '#sim/simProtocol.js';
import { onSnapshot } from '#sim/snapshotTick.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { autoClock, autoSend, autoTarget } from '#sim/decaySpeed.js';

/** Ask `decayInfo` at most this often (ms, Req 42.4), and after a nuclide change this soon. */
export const POLL_MS = 1000;
export const EARLY_MS = 250;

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
});
let s = fresh();
/** @type {Set<(v: SpeedView) => void>} */
const listeners = new Set();

/** The state the control draws. @returns {SpeedView} */
export const speedView = () => ({
  mode: s.mode,
  factor: s.factor,
  sceneFactor: s.sceneFactor,
  shortest: s.shortest,
});

/** Run `fn` after every change; returns the unsubscribe. @param {(v: SpeedView) => void} fn */
export function subscribe(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
function notify() {
  const v = speedView();
  for (const fn of listeners) fn(v);
}

/** Forget everything, as a page load does (tests). */
export function forgetDecaySpeed() {
  s = fresh();
  notify();
}

const epochOf = (/** @type {any} */ c) => (typeof c?.epoch === 'function' ? c.epoch() : 0);
/** A reply to a request made in `epoch` still applies: no load or reset since. */
const current = (/** @type {number} */ epoch) =>
  s.epoch === epoch && epochOf(bridge.client) === epoch;

/** A new epoch: the OD19 default of the scene `SimState.activeExperiment` names. */
function loaded(/** @type {number} */ epoch) {
  const own = Number(getExperiment(String(SimState.activeExperiment ?? ''))?.decayClock?.scale);
  const scene = own > 0 ? own : null;
  s = { ...fresh(), epoch, mode: scene ? 'scene' : 'auto', sceneFactor: scene, factor: scene };
  notify();
}

/** The client, its epoch checked: a new one resets the mode first. */
function client() {
  const c = bridge.client;
  if (typeof c?.request !== 'function') return null;
  const epoch = epochOf(c);
  if (epoch !== s.epoch) loaded(epoch);
  return c;
}

/** Send one `decayScale` Command; its reply sets the factor. */
function send(/** @type {any} */ c, /** @type {number} */ scale) {
  const epoch = s.epoch;
  s.sending = true;
  return Promise.resolve(c.request('decayScale', { scale }))
    .then((r) => {
      if (current(epoch) && Number.isFinite(Number(r?.scale))) s.factor = Number(r.scale);
      return r?.ok === true;
    })
    .catch(() => false)
    .finally(() => {
      if (s.epoch === epoch) s.sending = false;
      notify();
    });
}

/** A `decayInfo` reply: the factor and the shortest, then Auto's one Command if due. */
function onInfo(/** @type {any} */ c, /** @type {any} */ info) {
  const scale = Number(info?.scale);
  if (!Number.isFinite(scale)) return null; // an older worker, or a stand-in client
  s.factor = scale;
  s.shortest = info.shortest ?? null;
  const t = s.shortest?.halfLifeS ?? NaN;
  if (s.mode === 'auto' && s.shortest && autoSend(scale, autoTarget(t)))
    return send(c, autoClock(t));
  notify();
  return null;
}

/** Ask the worker's `decayInfo` now. */
function poll(/** @type {any} */ c, /** @type {number} */ now) {
  const epoch = s.epoch;
  Object.assign(s, { busy: true, at: now });
  return Promise.resolve(c.request('decayInfo'))
    .then((info) => (current(epoch) ? onInfo(c, info) : null))
    .catch(() => null)
    .finally(() => {
      if (s.epoch === epoch) s.busy = false;
    });
}

/** A signature of the nuclides in Snapshot `snap`: it changes when any atom's (Z, N, flags) does. */
function nuclideSig(/** @type {any} */ snap) {
  const C = snap?.comp;
  if (!C) return '';
  let [a, b, f] = [0, 0, 0];
  for (let k = 0; k < snap.nAtoms; k++) {
    const v = C[k * COMP_STRIDE] * 1024 + C[k * COMP_STRIDE + 1] + 1;
    [a, b, f] = [a + v, b + v * v, f + C[k * COMP_STRIDE + 4]];
  }
  return `${snap.nAtoms}:${a}:${b}:${f}`;
}

/**
 * The Snapshot hook: a new epoch resets the mode, a layer switch redraws
 * the mounts, and while the layer is on `decayInfo` is asked once a second,
 * or after `EARLY_MS` when the nuclides changed. Returns the read's promise
 * when it asked (tests), else null.
 * @param {any} [snap] @param {number} [now]
 */
export function tick(snap, now = Date.now()) {
  const c = client();
  const on = snap?.subatomic ?? SimState.subatomic === true;
  if (on !== s.layer) {
    s.layer = on; // the mounts show or hide with the layer
    notify();
  }
  if (!c || !on || s.busy || s.sending) return null;
  const sig = nuclideSig(snap);
  if (now - s.at < (sig === s.sig ? POLL_MS : EARLY_MS)) return null;
  s.sig = sig;
  return poll(c, now);
}

/**
 * The user's choice `key`: a preset factor ('1', '1e+24', …), 'scene' or
 * 'auto'. A factor or Scene sends one `decayScale` Command; Auto asks
 * `decayInfo` and sends the Auto_Clock if it is due. Resolves when done.
 * @param {string} key
 */
export function choose(key) {
  const c = client();
  if (!c) return Promise.resolve(null);
  if (key === 'auto') {
    s.mode = 'auto';
    notify();
    return s.busy || s.sending ? Promise.resolve(null) : poll(c, Date.now());
  }
  const scale = key === 'scene' ? s.sceneFactor : Number(key);
  if (scale === null || !(scale >= 0) || !Number.isFinite(scale)) return Promise.resolve(null);
  s.mode = key === 'scene' ? 'scene' : 'fixed';
  s.factor = scale;
  const sent = send(c, scale); // posted first, so a read a redraw asks for sees the new factor
  notify();
  return sent;
}

/** Run the Snapshot hook on the page (sandbox boot); returns the unbind. */
export const bindDecaySpeed = () => onSnapshot((snap) => void tick(snap));
