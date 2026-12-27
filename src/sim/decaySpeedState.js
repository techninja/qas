/**
 * The Decay_Speed_Control's choices, its Auto_Clock and the clock a
 * placement sends first (subatomic-expansion tasks 13.5 and 15.1; Req
 * 42.2–42.5, 49.1–49.4; design Components 24 and 27), over the shared state
 * of `decaySpeedStore.js` that every mount of `decaySpeedControl.js` draws:
 * the Inspector's and the Radiation_Analysis header's (task 13.17). The
 * worker requests are `decaySpeedCmds.js`. The store's `speedView`,
 * `subscribe` and `forgetDecaySpeed` are re-exported here.
 *
 * - *Mode.* `scene` (the loaded scene's own Decay_Clock, the catalog
 *   `decayClock` record), `fixed` (a preset) or `auto`. Each choice sends
 *   one `decayScale` Command. The load default (OD19) is the store's.
 * - *Auto.* While the layer is on, each Snapshot may ask the worker's
 *   `decayInfo` read: once a second, or after 250 ms when the nuclides in
 *   the Snapshot changed. With a shortest Decaying_Nuclide present and the
 *   factor outside a factor of 2 of its Auto_Clock, it sends the Auto_Clock;
 *   with none present it keeps the factor. One read is in flight at a time
 *   and none while a `decayScale` is, so one change sends one Command. Auto
 *   also fetches the Nuclide_Page_Data once, for the placements.
 * - *A placement (OD27).* `autoForPlacement(z, n)` runs before the page
 *   posts the `addAtomZ` or `addAtom` Command: in Auto, a Decaying_Nuclide
 *   that would be the shortest present sends its Auto_Clock first, so it
 *   decays under that clock from its first frame (`decaySpeedPlace.js`).
 *
 * Nothing here calls the kernel; `bindDecaySpeed` runs the Snapshot hook.
 * @module sim/decaySpeedState
 */
import SimState from '#store/SimState.js';
import { COMP_STRIDE } from '#sim/simProtocol.js';
import { onSnapshot } from '#sim/snapshotTick.js';
import { fullTierStatus, loadFullTier } from '#sim/nuclideFull.js';
import { placementClock } from '#sim/decaySpeedPlace.js';
import { poll, send } from '#sim/decaySpeedCmds.js';
import { client, notify, state as s } from '#sim/decaySpeedStore.js';

export { forgetDecaySpeed, speedView, subscribe } from '#sim/decaySpeedStore.js';

/** Ask `decayInfo` at most this often (ms, Req 42.4), and after a nuclide change this soon. */
export const POLL_MS = 1000;
export const EARLY_MS = 250;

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
  if (!c || !on) return null;
  if (s.mode === 'auto' && fullTierStatus() === 'idle') void loadFullTier('decaySpeed'); // Req 49.2
  if (s.busy || s.sending) return null;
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

/**
 * Call just before posting the placement of (z, n), n −1 for Natural_Mode
 * (Req 49.1–49.4; OD27). While Auto is chosen and the layer is on, a placed
 * Decaying_Nuclide whose half-life is no longer than the shortest present
 * sends its Auto_Clock as one `decayScale` Command, which the worker applies
 * and logs before the placement that follows it on the same port. Nothing
 * is sent for a stable or an unmodelled nuclide, for one a shorter-lived
 * nuclide outruns (Auto already holds that one's clock), or before the page
 * data is loaded: the next `decayInfo` read then sets Auto (Req 49.3).
 * Returns the Command's promise, or null when nothing was sent.
 * @param {number} z @param {number} [n]
 */
export function autoForPlacement(z, n = -1) {
  const c = client();
  if (!c || s.mode !== 'auto' || s.layer !== true) return null;
  const clock = placementClock(z, n);
  if (!clock) return null;
  const shorter = (s.shortest?.halfLifeS ?? Infinity) < clock.halfLifeS * (1 - 1e-6); // the kernel's is f32
  if (shorter) return null;
  s.placed++; // a read asked before this describes the field without the atom
  return send(c, clock.scale);
}

/** Run the Snapshot hook on the page (sandbox boot); returns the unbind. */
export const bindDecaySpeed = () => onSnapshot((snap) => void tick(snap));
