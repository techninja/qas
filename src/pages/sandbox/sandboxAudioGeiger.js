/**
 * The Geiger_Channel's page wiring (subatomic-expansion task 3.14; Req 19.2,
 * 19.4; design Component 11): every particle the Geiger_Counter counts
 * (`onGeigerHit`, sandboxFieldRadiationGeiger.js, fed by every Track_Delivery
 * since task 3.28, so none is skipped) is one tick of the page's
 * Audio_Engine (`audioGeiger.js`).
 *
 * Nothing sounds while audio is off (`SimState.audioEnabled`, so no engine or
 * AudioContext is made, and a hit then forgets the count rate) or while the
 * scene has the Subatomic_Layer off (`subatomicOn`). Reads the hits only and
 * sends no Command (Req 19.4).
 * @module pages/sandbox/sandboxAudioGeiger
 */
import SimState from '#store/SimState.js';
import { subatomicOn } from '#sim/wasmBridgeComp.js';
import { onGeigerHit } from '#pages/sandbox/sandboxFieldRadiationGeiger.js';
import { audioEngine } from '#utils/audioSynth.js';
import { createGeigerAudio } from '#utils/audioGeiger.js';

/** @type {ReturnType<typeof createGeigerAudio> | null} the bound page's ticks */
let voice = null;

/** The bound page's tick counters (`createGeigerAudio().stats`), or null before the first tick. */
export const geigerAudioStats = () => voice?.stats() ?? null;

/**
 * Bind the Geiger_Counter's hits to the Geiger ticks.
 * @param {{ engine?: () => ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>,
 *   on?: () => boolean, layer?: () => boolean }} [deps]
 *   the engine (default the page's), whether audio is on (`SimState.audioEnabled`), and
 *   whether the scene has the Subatomic_Layer on (`subatomicOn`)
 * @returns {() => void} unbind
 */
export function bindGeigerAudio(deps = {}) {
  const { engine = audioEngine, on = () => SimState.audioEnabled, layer = subatomicOn } = deps;
  voice = null;
  return onGeigerHit((hit) => {
    if (!on()) return void voice?.reset();
    if (layer()) (voice ??= createGeigerAudio(engine())).click(hit);
  });
}
