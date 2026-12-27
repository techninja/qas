/**
 * Shared harness for the Audio_Mixer node tests (`audioMixer*.test.js`): an
 * in-memory Web Storage, and a mixer over an engine on the fake AudioContext
 * whose Snapshot reader appears at the enable gesture, as on the page.
 * @module utils/audioMixerKit
 */
import { createAudioEngine } from '#utils/audioEngine.js';
import { MIX_DEFAULTS } from '#utils/audioChannels.js';
import { createAudioMixer } from '#utils/audioMixer.js';
import { createSnapshotAudio } from '#utils/audioSnapshot.js';
import { fakeAudioContext, lastTarget } from '#utils/audioTestKit.js';
import { fakeSnapshot } from '#utils/audioSnapKit.js';

/** The default levels: the master and every Mixer_Channel (`MIX_DEFAULTS`). */
export const DEFAULT_LEVELS = MIX_DEFAULTS;

/** In-memory Web Storage; `map` holds the raw records. */
export function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (/** @type {string} */ k) => map.get(k) ?? null,
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => void map.set(k, String(v)),
  };
}

/**
 * An engine over a counting fake-context factory and a mixer over `storage`.
 * `gesture()` enables the engine, makes the reader and applies the mixer to
 * it (as `initAudioIfNeeded` does); `run(n, T)` sounds n Snapshots at T K.
 * @param {ReturnType<typeof memoryStorage>} [storage]
 */
export function mixerRig(storage = memoryStorage()) {
  const made = /** @type {any[]} */ ([]);
  const createContext = () => made[made.push(fakeAudioContext()) - 1];
  const engine = createAudioEngine({ createContext });
  /** @type {ReturnType<typeof createSnapshotAudio> | null} */
  let reader = null;
  const mixer = createAudioMixer({ engine, reader: () => reader, storage });
  const gesture = () => {
    engine.enable();
    reader = createSnapshotAudio(engine);
    mixer.apply();
    return reader;
  };
  let frame = 0;
  const atoms = [{ id: 1 }, { id: 2, x: 9 }];
  const run = (/** @type {number} */ n, /** @type {number} */ temp) => {
    for (let i = 0; i < n; i++) {
      made[0].currentTime += 1 / 60;
      reader?.frame(fakeSnapshot({ frame: ++frame, atoms, temp }));
    }
  };
  const master = () => lastTarget(engine.bus.master.gain);
  return { made, engine, mixer, storage, gesture, run, master, reader: () => reader };
}
