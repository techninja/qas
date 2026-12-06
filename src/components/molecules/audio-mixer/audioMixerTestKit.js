/**
 * Shared harness for the `<audio-mixer>` browser tests: the component CSS,
 * a mount over an engine on the fake AudioContext with its Snapshot reader
 * and an in-memory `ui.audio`, and helpers that drive the controls.
 * @module components/molecules/audio-mixer/audioMixerTestKit
 */
import { MIX_DEFAULTS } from '#utils/audioChannels.js';
import { createAudioEngine } from '#utils/audioEngine.js';
import { createAudioMixer } from '#utils/audioMixer.js';
import { LEVEL_NAMES } from '#utils/audioPrefs.js';
import { createSnapshotAudio } from '#utils/audioSnapshot.js';
import { fakeAudioContext } from '#utils/audioTestKit.js';
import './audio-mixer.js';

export const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
export const settle = async () => (await frame(), frame());
/** The fader names, in order: the master, then each Mixer_Channel. */
export const FADERS = [...LEVEL_NAMES];
/** The default levels. */
export const STANDARD = { ...MIX_DEFAULTS };

/** A control's accessible name: its aria-label, else its label's text, else its own. */
export const nameOf = (/** @type {HTMLElement} */ c) =>
  (c.getAttribute('aria-label') ?? (c.closest('label') ?? c).textContent).trim();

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
  /** The `<details>` section around the element, when mounted in one. @type {any} */
  section: null,
  /** Remove the element (and its section). */
  unmount() {
    (kit.section ?? kit.el)?.remove();
    kit.el = null;
    kit.section = null;
  },
};

/**
 * Mount an `<audio-mixer>`: over an engine on the fake context (enabled
 * unless `enable` is false) with its reader, or, with `page`, the page's own.
 * With `section`, it sits in a Developer_Drawer-wide `<details>` section,
 * open unless `section` is 'closed'.
 * @param {ReturnType<typeof memoryStorage>} [storage]
 * @param {{ enable?: boolean, page?: boolean, section?: 'open' | 'closed' }} [opts]
 */
export async function mountMixer(storage = memoryStorage(), opts = {}) {
  const { enable = true, page = false, section } = opts;
  kit.el = document.createElement('audio-mixer');
  if (section) {
    kit.section = Object.assign(document.createElement('details'), { open: section === 'open' });
    kit.section.style.width = 'min(32rem, calc(100% - 1rem))'; // the drawer's width
    kit.section.innerHTML = '<summary>Audio mixer</summary>';
    kit.section.append(kit.el);
  }
  let engine = null;
  let reader = null;
  if (!page) {
    engine = createAudioEngine({ createContext: () => /** @type {any} */ (fakeAudioContext()) });
    if (enable) engine.enable();
    reader = createSnapshotAudio(engine);
    kit.el.mixer = createAudioMixer({ engine, reader: () => reader, storage });
  }
  document.body.append(kit.section ?? kit.el);
  await settle();
  return { engine, reader };
}
