/**
 * The Decay_Speed_Control's Commands and its Auto_Clock (subatomic-expansion
 * task 13.5; Req 42.2–42.5; design Component 24), over the shared state of
 * `decaySpeedStore.js` that every mount of `decaySpeedControl.js` draws: the
 * Inspector's and the Radiation_Analysis header's (task 13.17). The store's
 * `speedView`, `subscribe` and `forgetDecaySpeed` are re-exported here.
 *
 * - *Mode.* `scene` (the loaded scene's own Decay_Clock, the catalog
 *   `decayClock` record), `fixed` (a preset) or `auto`. Each choice sends
 *   one `decayScale` Command, which the Sim_Worker applies at its next frame
 *   boundary and logs with its frame, so a session replays on the CLI. The
 *   load default (OD19) is the store's.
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
import { COMP_STRIDE } from '#sim/simProtocol.js';
import { onSnapshot } from '#sim/snapshotTick.js';
import { autoClock, autoSend, autoTarget } from '#sim/decaySpeed.js';
import { client, current, notify, state as s } from '#sim/decaySpeedStore.js';

export { forgetDecaySpeed, speedView, subscribe } from '#sim/decaySpeedStore.js';

/** Ask `decayInfo` at most this often (ms, Req 42.4), and after a nuclide change this soon. */
export const POLL_MS = 1000;
export const EARLY_MS = 250;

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
