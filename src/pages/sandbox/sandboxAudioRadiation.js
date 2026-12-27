/**
 * The Radiation_Channel's page wiring (subatomic-expansion tasks 13.10,
 * 13.12, 13.13, 15.3; Req 36.2, 36.7, 37.5–37.7, 38, 39, 50; design
 * Components 21, 22, 27): every Radiation_Delivery (`onTrackDelivery`, all
 * of them, with the Particle_Births and Decay_Events) is read by the
 * Radiation_Voices and Radiation_Textures (`audioRadiation.js`) and by the
 * transmutation audio (`audioTransmuteAudio.js`), which also reads every
 * mirrored Snapshot (`onSnapshot`), placed in the renderer's last view with
 * the Selection and quantised to the Snapshot reader's scale and key.
 *
 * The gates:
 * - Audio off (`SimState.audioEnabled`): no engine, no AudioContext and no
 *   voice is made, and the readers fade what sounds and forget their state.
 * - The Subatomic_Layer off (`subatomicOn`): nothing plays.
 * - The first delivery after an enable (`audioStarts`, or audio seen off) or
 *   a Reset mix (`mixResets`) plays nothing (Req 50.1): it fades the
 *   radiation voices and forgets the rates, and its decays and the changes
 *   they cause are absorbed. A scene load's or reset's first delivery (a new
 *   worker `epoch`) sounds (Req 50.2) after the old scene's voices fade and
 *   its rates are forgotten; the budget and the texture bound a burst.
 * - The transmutation reader forgets the old scene once per new epoch, at
 *   the delivery or the Snapshot that brings it, so the new scene's first
 *   Snapshot is only stored (no spurious (Z, N) jump) while the first
 *   delivery's decays wait for their change. The first Snapshot after an
 *   enable, a Reset mix or the layer seen off is only stored too.
 * - The voices play through the radiation channel gain: the engine's
 *   enable, the Soft_Start fade, the faders, mutes, Calm and Reset mix.
 * A change or a decay that waits for its partner is released by a timer
 * every FLUSH_MS while any waits, so a Composition_API operation on a
 * paused scene still sounds. Reads only; sends no Command.
 * @module pages/sandbox/sandboxAudioRadiation
 */
import SimState from '#store/SimState.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { onSnapshot, onTrackDelivery } from '#sim/snapshotTick.js';
import { lastView } from '#sim/renderPick.js';
import { audioEngine, audioStarts, snapshotAudio } from '#utils/audioSynth.js';
import { mixResets } from '#utils/audioMixer.js';
import { selectionIds } from '#utils/audioPan.js';
import { createRadiationAudio } from '#utils/audioRadiation.js';
import { createTransmuteAudio } from '#utils/audioTransmuteAudio.js';
import { CHANGE_HOLD_S } from '#utils/audioTransmute.js';

/** The waits' release timer (ms): a change's hold. */
export const FLUSH_MS = CHANGE_HOLD_S * 1000;

/** @type {ReturnType<typeof createRadiationAudio> | null} the bound page's voices */
let voice = null;
/** @type {ReturnType<typeof createTransmuteAudio> | null} the bound page's transmutation sounds */
let trans = null;

/** The bound page's radiation counters (`createRadiationAudio().stats`), or null before the first voice. */
export const radiationAudioStats = () => voice?.stats() ?? null;
/** What the bound page's radiation audio sounds now (`createRadiationAudio().state`), or null. */
export const radiationAudioState = () => voice?.state() ?? null;
/** The bound page's transmutation counters (`createTransmuteAudio().stats`), or null. */
export const transmuteAudioStats = () => trans?.stats() ?? null;
/** What the bound page's transmutation audio sounds now (`createTransmuteAudio().state`), or null. */
export const transmuteAudioState = () => trans?.state() ?? null;

/**
 * Bind the Radiation_Deliveries and the Snapshots to the radiation and
 * transmutation sounds.
 * @param {{ engine?: () => ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>,
 *   on?: () => boolean, layer?: () => boolean,
 *   view?: () => import('#utils/audioPan.js').PanView | null | undefined,
 *   consonance?: () => { scale?: unknown, key?: unknown } | null | undefined,
 *   starts?: () => number, resets?: () => number,
 *   defer?: (fn: () => void, ms: number) => unknown }} [deps]
 *   the engine (default the page's), whether audio is on (`SimState.audioEnabled`), whether
 *   the scene has the Subatomic_Layer on (`subatomicOn`), the drawn view (`lastView`), the
 *   Consonance_Scale's holder (the page's Snapshot reader), the enable count (`audioStarts`),
 *   the Reset mix count (`mixResets`) and the timer (`setTimeout`)
 * @returns {() => void} unbind
 */
export function bindRadiationAudio(deps = {}) {
  const { engine = audioEngine, on = () => SimState.audioEnabled, layer = subatomicOn } = deps;
  const { view = lastView, consonance = snapshotAudio, starts = audioStarts } = deps;
  const { resets = mixResets, defer = (fn, ms) => setTimeout(fn, ms) } = deps;
  const opts = { view, selection: () => selectionIds(SimState), consonance };
  /** Enables and Reset mixes so far: a change silences the next delivery (Req 50.1). */
  const enables = () => starts() + resets();
  /**
   * The last delivery's epoch and enable count, the last Snapshot's enable
   * count, and the epoch the transmutation reader holds; NaN after audio off.
   */
  let [epoch, start, snapStart, transEpoch] = [NaN, NaN, NaN, NaN];
  let [bound, waiting] = [true, false];
  [voice, trans] = [null, null];
  const make = () => {
    const e = engine();
    voice ??= createRadiationAudio(e, opts);
    trans ??= createTransmuteAudio(e, opts);
    return { voice, trans };
  };
  /**
   * Forget the old scene's transmutation state once per new epoch `e`, or now when `fresh`.
   * @param {ReturnType<typeof make>} r @param {number | undefined} e
   */
  const rebase = (r, e, fresh = false) => {
    if (fresh || e !== transEpoch) r.trans.reset();
    transEpoch = e;
  };
  /** Release the transmutation waits every FLUSH_MS while any waits. */
  const wait = () => {
    if (waiting || !trans?.pending()) return;
    waiting = true;
    defer(() => {
      waiting = false;
      if (!bound || !on() || !layer()) return;
      trans?.flush();
      wait();
    }, FLUSH_MS);
  };
  const offDelivery = onTrackDelivery((d) => {
    if (!on()) {
      [epoch, start, transEpoch] = [NaN, NaN, NaN];
      voice?.reset();
      return void trans?.reset();
    }
    if (!layer()) return;
    const silent = enables() !== start; // an enable, audio seen off, or a Reset mix
    const load = d?.epoch !== epoch; // a scene load or a reset: it sounds
    [epoch, start] = [d?.epoch, enables()];
    const r = make();
    if (silent || load) r.voice.reset();
    if (!silent) r.voice.deliver(/** @type {any} */ (d));
    rebase(r, d?.epoch);
    r.trans.deliver(d, undefined, silent);
    wait();
  });
  const offSnapshot = onSnapshot((snap) => {
    if (!on() || !layer() || !snap) {
      snapStart = NaN;
      if (!on()) trans?.reset();
      return;
    }
    const fresh = enables() !== snapStart;
    snapStart = enables();
    const r = make();
    rebase(r, snap.epoch, fresh);
    r.trans.snapshot(snap);
    wait();
  });
  return () => {
    bound = false;
    offDelivery();
    offSnapshot();
  };
}
