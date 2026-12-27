/**
 * The Decay_Speed_Control's two worker requests and their reply rules
 * (subatomic-expansion tasks 13.5 and 15.1; Req 42.2–42.5, 49.1; design
 * Components 24 and 27), over the shared state of `decaySpeedStore.js`.
 * `decaySpeedState.js` decides when to send them.
 *
 * - `send(c, scale)`: one `decayScale` Command, which the Sim_Worker applies
 *   on arrival between two steps and logs with its frame, so a session
 *   replays on the CLI. Its reply sets the factor.
 * - `poll(c, now)`: the `decayInfo` read. Its reply sets the factor and the
 *   shortest Decaying_Nuclide and, in Auto, sends the Auto_Clock when the
 *   factor lies outside a factor of 2 of it. A reply from an older epoch is
 *   dropped, and so is one asked before a placement sent its own Auto_Clock
 *   (`state.placed`, task 15.1): it describes the field without the placed
 *   atom, so its Command could undo the placement's.
 * @module sim/decaySpeedCmds
 */
import { autoClock, autoSend, autoTarget } from '#sim/decaySpeed.js';
import { current, notify, state as s } from '#sim/decaySpeedStore.js';

/** Send one `decayScale` Command; its reply sets the factor. */
export function send(/** @type {any} */ c, /** @type {number} */ scale) {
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
export function poll(/** @type {any} */ c, /** @type {number} */ now) {
  const [epoch, placed] = [s.epoch, s.placed];
  Object.assign(s, { busy: true, at: now });
  return Promise.resolve(c.request('decayInfo'))
    .then((info) => (current(epoch) && s.placed === placed ? onInfo(c, info) : null))
    .catch(() => null)
    .finally(() => {
      if (s.epoch === epoch) s.busy = false;
    });
}
