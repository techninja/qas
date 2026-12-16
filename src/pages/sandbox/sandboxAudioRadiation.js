/**
 * The Radiation_Channel's page wiring (subatomic-expansion task 13.10; Req
 * 36.2, 36.7; design Component 21, D22): every Radiation_Delivery
 * (`onTrackDelivery`, which carries each published Snapshot's
 * Particle_Births since task 13.1, so none is skipped) is read by the page's
 * Radiation_Voices (`audioRadiation.js`), placed in the renderer's last view
 * with the Selection, and quantised to the Snapshot reader's
 * Consonance_Scale and key.
 *
 * The gates: nothing sounds while audio is off (`SimState.audioEnabled`, so
 * no engine or AudioContext is made, and the reader forgets its state), or
 * while the scene has the Subatomic_Layer off (`subatomicOn`). The voices
 * play through the engine's channel gain, so they wait for its enable and
 * pass the Soft_Start fade, the master, the Calm_Preset cap and the mutes
 * like every source. Task 13.12 adds the first-delivery rule and the
 * Radiation_Budget here, and task 13.13 the decay motifs and transmutation
 * sounds on the same deliveries. Reads the deliveries only and sends no
 * Command.
 * @module pages/sandbox/sandboxAudioRadiation
 */
import SimState from '#store/SimState.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { onTrackDelivery } from '#sim/snapshotTick.js';
import { lastView } from '#sim/renderPick.js';
import { audioEngine, snapshotAudio } from '#utils/audioSynth.js';
import { selectionIds } from '#utils/audioPan.js';
import { createRadiationAudio } from '#utils/audioRadiation.js';

/** @type {ReturnType<typeof createRadiationAudio> | null} the bound page's voices */
let voice = null;

/** The bound page's radiation counters (`createRadiationAudio().stats`), or null before the first voice. */
export const radiationAudioStats = () => voice?.stats() ?? null;

/**
 * Bind the Radiation_Deliveries to the Radiation_Voices.
 * @param {{ engine?: () => ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>,
 *   on?: () => boolean, layer?: () => boolean,
 *   view?: () => import('#utils/audioPan.js').PanView | null | undefined,
 *   consonance?: () => { scale?: unknown, key?: unknown } | null | undefined }} [deps]
 *   the engine (default the page's), whether audio is on (`SimState.audioEnabled`), whether
 *   the scene has the Subatomic_Layer on (`subatomicOn`), the drawn view (`lastView`) and
 *   the Consonance_Scale's holder (the page's Snapshot reader)
 * @returns {() => void} unbind
 */
export function bindRadiationAudio(deps = {}) {
  const { engine = audioEngine, on = () => SimState.audioEnabled, layer = subatomicOn } = deps;
  const { view = lastView, consonance = snapshotAudio } = deps;
  const selection = () => selectionIds(SimState);
  voice = null;
  return onTrackDelivery((d) => {
    if (!on()) return void voice?.reset();
    if (!layer() || !(/** @type {any} */ (d)?.nBirths > 0)) return;
    voice ??= createRadiationAudio(engine(), { view, selection, consonance });
    voice.deliver(/** @type {any} */ (d));
  });
}
