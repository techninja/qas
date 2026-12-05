/**
 * Shared harness for the `<audio-mixer>` browser tests: the component CSS,
 * a mount over an engine on the fake AudioContext with its Snapshot reader
 * and an in-memory `ui.audio`, and helpers that drive the controls.
 * @module components/molecules/audio-mixer/audioMixerTestKit
 */
import { createAudioEngine } from '#utils/audioEngine.js';
import { createAudioMixer } from '#utils/audioMixer.js';
import { createSnapshotAudio } from '#utils/audioSnapshot.js';
import { fakeAudioContext } from '#utils/audioTestKit.js';
import './audio-mixer.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
export const settle = async () => (await frame(), frame());
/** The fader names, in order. */
export const FADERS = ['master', 'ambience', 'events', 'collisions'];
/** The default faders. */
export const STANDARD = { master: 0.8, ambience: 0.5, events: 0.7, collisions: 0.5 };

/** In-memory Web Storage. */
export const memoryStorage = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)) };
};

/** Load the component stylesheet (target sizes are styling). */
export async function loadMixerCss() {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
  link.href = '/src/components/molecules/audio-mixer/audio-mixer.css';
  await new Promise((ok, fail) => {
    Object.assign(link, { onload: ok, onerror: fail });
    document.head.append(link);
  });
}

/** The mounted element and its control helpers. */
export const kit = {
  /** @type {any} */ el: null,
  /** @param {string} s */
  $: (s) => kit.el.querySelector(s),
  /** Set a control's value (a checkbox's checked) and fire `type` on it. */
  async set(/** @type {string} */ name, /** @type {any} */ value, type = 'input') {
    const c = kit.$(`[name="${name}"]`);
    if (c.type === 'checkbox') c.checked = value;
    else c.value = String(value);
    c.dispatchEvent(new Event(type, { bubbles: true }));
    await settle();
  },
  /** Click a button. @param {string} name */
  press: async (name) => (kit.$(`button[name="${name}"]`).click(), settle()),
  /** A button's aria-pressed. @param {string} name */
  pressed: (name) => kit.$(`button[name="${name}"]`).getAttribute('aria-pressed'),
  /** Remove the element. */
  unmount() {
    kit.el?.remove();
    kit.el = null;
  },
};

/**
 * Mount an `<audio-mixer>`: over an engine on the fake context (enabled
 * unless `enable` is false) with its reader, or, with `page`, the page's own.
 * @param {ReturnType<typeof memoryStorage>} [storage]
 * @param {{ enable?: boolean, page?: boolean }} [opts]
 */
export async function mountMixer(storage = memoryStorage(), { enable = true, page = false } = {}) {
  kit.el = document.createElement('audio-mixer');
  let engine = null;
  let reader = null;
  if (!page) {
    engine = createAudioEngine({ createContext: () => /** @type {any} */ (fakeAudioContext()) });
    if (enable) engine.enable();
    reader = createSnapshotAudio(engine);
    kit.el.mixer = createAudioMixer({ engine, reader: () => reader, storage });
  }
  document.body.append(kit.el);
  await settle();
  return { engine, reader };
}
