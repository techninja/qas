/**
 * The Radiation_Channel's page wiring (subatomic-expansion tasks 13.10,
 * 13.12; Req 36.2, 36.7, 37.5–37.7; design Component 21, D22): every
 * Radiation_Delivery (`onTrackDelivery`, which carries each published
 * Snapshot's Particle_Births since task 13.1, so none is skipped) is read by
 * the page's Radiation_Voices and Radiation_Textures (`audioRadiation.js`),
 * placed in the renderer's last view with the Selection, and quantised to
 * the Snapshot reader's Consonance_Scale and key.
 *
 * The gates:
 * - Audio off (`SimState.audioEnabled`): no engine, no AudioContext and no
 *   voice is made, and the reader fades what sounds and forgets its rates.
 * - The Subatomic_Layer off (`subatomicOn`): nothing plays.
 * - The first delivery after an enable (`audioStarts`, or audio seen off), a
 *   scene load or a reset (a new worker epoch, the delivery's `epoch`) plays
 *   nothing: it fades what sounds and forgets the rates, as the Soft_Start
 *   rule does with the first Snapshot (Req 33.25).
 * - The voices play through the radiation channel gain, so they wait for
 *   the engine's enable and follow the Soft_Start fade, the master fader, the
 *   channel fader and mute, the Calm_Preset cap (0.3) and Reset mix (0.5)
 *   like every source.
 * Task 13.13 adds the decay motifs and transmutation sounds on the same
 * deliveries. Reads the deliveries only and sends no Command.
 * @module pages/sandbox/sandboxAudioRadiation
 */
import SimState from '#store/SimState.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { onTrackDelivery } from '#sim/snapshotTick.js';
import { lastView } from '#sim/renderPick.js';
import { audioEngine, audioStarts, snapshotAudio } from '#utils/audioSynth.js';
import { selectionIds } from '#utils/audioPan.js';
import { createRadiationAudio } from '#utils/audioRadiation.js';

/** @type {ReturnType<typeof createRadiationAudio> | null} the bound page's voices */
let voice = null;

/** The bound page's radiation counters (`createRadiationAudio().stats`), or null before the first voice. */
export const radiationAudioStats = () => voice?.stats() ?? null;
/** What the bound page's radiation audio sounds now (`createRadiationAudio().state`), or null. */
export const radiationAudioState = () => voice?.state() ?? null;

/**
 * Bind the Radiation_Deliveries to the Radiation_Voices.
 * @param {{ engine?: () => ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>,
 *   on?: () => boolean, layer?: () => boolean,
 *   view?: () => import('#utils/audioPan.js').PanView | null | undefined,
 *   consonance?: () => { scale?: unknown, key?: unknown } | null | undefined,
 *   starts?: () => number }} [deps]
 *   the engine (default the page's), whether audio is on (`SimState.audioEnabled`), whether
 *   the scene has the Subatomic_Layer on (`subatomicOn`), the drawn view (`lastView`), the
 *   Consonance_Scale's holder (the page's Snapshot reader) and the enable count (`audioStarts`)
 * @returns {() => void} unbind
 */
export function bindRadiationAudio(deps = {}) {
  const { engine = audioEngine, on = () => SimState.audioEnabled, layer = subatomicOn } = deps;
  const { view = lastView, consonance = snapshotAudio, starts = audioStarts } = deps;
  const selection = () => selectionIds(SimState);
  /** The last sounded delivery's epoch and enable count; NaN after audio off. */
  let [epoch, start] = [NaN, NaN];
  voice = null;
  return onTrackDelivery((d) => {
    if (!on()) {
      [epoch, start] = [NaN, NaN];
      return void voice?.reset();
    }
    if (!layer()) return;
    const fresh = d?.epoch !== epoch || starts() !== start;
    [epoch, start] = [d?.epoch, starts()];
    voice ??= createRadiationAudio(engine(), { view, selection, consonance });
    if (fresh) voice.reset();
    else voice.deliver(/** @type {any} */ (d));
  });
}
