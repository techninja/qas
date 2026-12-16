/**
 * The Radiation_Channel's page wiring (subatomic-expansion tasks 13.10,
 * 13.12, 13.13; Req 36.2, 36.7, 37.5–37.7, 38, 39; design Components 21,
 * 22, D22, D23): every Radiation_Delivery (`onTrackDelivery`, which carries
 * each published Snapshot's Particle_Births and Decay_Events since task
 * 13.1, so none is skipped) is read by the page's Radiation_Voices and
 * Radiation_Textures (`audioRadiation.js`) and by the transmutation audio
 * (`audioTransmuteAudio.js`), which also reads every mirrored Snapshot
 * (`onSnapshot`) for the atoms whose (Z, N) changed. Both are placed in the
 * renderer's last view with the Selection, and quantised to the Snapshot
 * reader's Consonance_Scale and key.
 *
 * The gates:
 * - Audio off (`SimState.audioEnabled`): no engine, no AudioContext and no
 *   voice is made, and the readers fade what sounds and forget their state.
 * - The Subatomic_Layer off (`subatomicOn`): nothing plays.
 * - The first delivery after an enable (`audioStarts`, or audio seen off), a
 *   scene load or a reset (a new worker epoch, the delivery's `epoch`) plays
 *   nothing: it fades the radiation voices and forgets the rates, as the
 *   Soft_Start rule does with the first Snapshot (Req 33.25), and its
 *   decays and the changes they cause are absorbed. The first Snapshot
 *   after an enable, a new epoch or the layer seen off fades the
 *   transmutation voices and only becomes the one the next is compared with.
 * - The voices play through the radiation channel gain, so they wait for
 *   the engine's enable and follow the Soft_Start fade, the master fader, the
 *   channel fader and mute, the Calm_Preset cap (0.3) and Reset mix (0.5)
 *   like every source.
 * A change or a decay that waits for its partner (`audioTransmute.js`) is
 * released by a timer every FLUSH_MS while any waits, so a Composition_API
 * operation on a paused scene still sounds. Reads the deliveries and the
 * Snapshots only and sends no Command.
 * @module pages/sandbox/sandboxAudioRadiation
 */
import SimState from '#store/SimState.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { onSnapshot, onTrackDelivery } from '#sim/snapshotTick.js';
import { lastView } from '#sim/renderPick.js';
import { audioEngine, audioStarts, snapshotAudio } from '#utils/audioSynth.js';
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
 *   starts?: () => number, defer?: (fn: () => void, ms: number) => unknown }} [deps]
 *   the engine (default the page's), whether audio is on (`SimState.audioEnabled`), whether
 *   the scene has the Subatomic_Layer on (`subatomicOn`), the drawn view (`lastView`), the
 *   Consonance_Scale's holder (the page's Snapshot reader), the enable count (`audioStarts`)
 *   and the timer (`setTimeout`)
 * @returns {() => void} unbind
 */
export function bindRadiationAudio(deps = {}) {
  const { engine = audioEngine, on = () => SimState.audioEnabled, layer = subatomicOn } = deps;
  const { view = lastView, consonance = snapshotAudio, starts = audioStarts } = deps;
  const { defer = (fn, ms) => setTimeout(fn, ms) } = deps;
  const opts = { view, selection: () => selectionIds(SimState), consonance };
  /** The last sounded delivery's and Snapshot's epoch and enable count; NaN after audio off. */
  let [epoch, start, snapEpoch, snapStart] = [NaN, NaN, NaN, NaN];
  let [bound, waiting] = [true, false];
  [voice, trans] = [null, null];
  const make = () => {
    const e = engine();
    voice ??= createRadiationAudio(e, opts);
    trans ??= createTransmuteAudio(e, opts);
    return { voice, trans };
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
      [epoch, start] = [NaN, NaN];
      voice?.reset();
      return void trans?.reset();
    }
    if (!layer()) return;
    const fresh = d?.epoch !== epoch || starts() !== start;
    [epoch, start] = [d?.epoch, starts()];
    const r = make();
    if (fresh) r.voice.reset();
    else r.voice.deliver(/** @type {any} */ (d));
    r.trans.deliver(d, undefined, fresh);
    wait();
  });
  const offSnapshot = onSnapshot((snap) => {
    if (!on() || !layer() || !snap) {
      [snapEpoch, snapStart] = [NaN, NaN];
      if (!on()) trans?.reset();
      return;
    }
    const fresh = snap.epoch !== snapEpoch || starts() !== snapStart;
    [snapEpoch, snapStart] = [snap.epoch, starts()];
    const r = make();
    if (fresh) r.trans.reset();
    r.trans.snapshot(snap);
    wait();
  });
  return () => {
    bound = false;
    offDelivery();
    offSnapshot();
  };
}
