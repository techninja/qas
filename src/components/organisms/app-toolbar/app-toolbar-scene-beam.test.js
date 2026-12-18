/**
 * The scene-beam toggle in the source palette (subatomic-expansion task
 * 15.5; Req 52.4; design Component 28, D30), with the real toolbar and the
 * page's palette and scene-beam bindings, at 1024 × 768 and 768 × 1024:
 * - absent for a scene without a beam; after a load of a scene with one
 *   (`preset-loaded`) the "Neutrons and protons" section ends with a
 *   "Scene beam" caption, one named 44 px toggle, pressed, and a line saying
 *   what it emits;
 * - a tap sends one `sceneBeam { on: false }`, unpresses it, says what a
 *   stopped beam means, tells the page (SCENE_BEAM_EVENT), keeps the palette
 *   open and the focus on the toggle; a second tap sends `on: true`;
 * - a new epoch (a load turns the kernel's beam on) shows it on again, and
 *   a load of a scene without a beam takes it away; with no beam a switch
 *   sends nothing.
 * **Validates: Requirements 52.4**
 */
import { expect } from '@open-wc/testing';
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifySnapshot } from '#sim/snapshotTick.js';
import { bindToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { bindSourcePalette, renderSourcePalette } from '#pages/sandbox/sandboxFieldRadiationPalette.js'; // prettier-ignore
import * as sb from '#pages/sandbox/sandboxFieldBeamControl.js';
import { item, mountAt, record, settle, setup, unmount } from './appToolbarTestKit.js';

const CONTENT = '<div id="sourcePalette" data-tb-popover="source"></div>';
/** neutron_activation's scene meta `ignition` (`scenes.rs::scene_meta_json`). */
const BEAM = { type: 'beam', frame: 0, mode: 'thermal', el_a: 4, el_b: -1, energy_kj: 0, count: 1, frames: 45, pos: [60, 600, 0], dir: [0, 0, 0] }; // prettier-ignore
const TABLETS = [[1024, 768], [768, 1024]]; // prettier-ignore
let el, root, unbind;
/** @type {[string, any][]} */
let sent = [];
let epoch = 1;
const palette = () => /** @type {HTMLElement} */ (root.querySelector('[data-tb-source]'));
const toggle = () =>
  /** @type {HTMLElement | null} */ (palette().querySelector('[data-scene-beam]'));
const line = () => palette().querySelector('[data-scene-beam-state]')?.textContent;
/** A load of a scene whose meta `ignition` is `ig`, as `syncSceneState` and `loadClassicExperiment` do it. */
async function load(/** @type {any} */ ig) {
  SimState.currentIgnition = ig;
  epoch++;
  document.dispatchEvent(new CustomEvent('preset-loaded'));
  await settle();
}

describe('app-toolbar source palette: the scene-beam toggle', () => {
  before(setup);
  afterEach(async () => {
    unbind?.();
    SimState.currentIgnition = null;
    Object.assign(bridge, { client: null, lastEpoch: -1 });
    await unmount();
  });

  for (const [w, h] of TABLETS)
    it(`stops and restarts the loaded scene's beam at ${w}×${h}`, async () => {
      [sent, epoch] = [[], 1];
      bridge.client = /** @type {any} */ ({ epoch: () => epoch, send: (/** @type {string} */ t, /** @type {any} */ a) => sent.push([t, a]) }); // prettier-ignore
      ({ el, root } = await mountAt(w, { content: CONTENT }, h));
      expect(bindToolbar()).to.equal(true);
      bindSourcePalette(document);
      unbind = sb.bindSceneBeam(document, () => renderSourcePalette(document));
      item(root, 'source').click();
      await settle();
      expect([toggle(), line()], 'no beam, no toggle').to.deep.equal([null, undefined]);
      await load(BEAM);
      const group = palette().querySelector('[aria-label="Neutrons and protons"]');
      const caps = [...palette().querySelectorAll('.tb-pal-cap')].map((c) => c.textContent);
      expect([Boolean(group), caps.indexOf('Scene beam') === caps.indexOf('Neutrons and protons') + 1]).to.deep.equal([true, true]); // prettier-ignore
      const b = /** @type {HTMLElement} */ (toggle());
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      expect([r.width >= 44, r.height >= 44, r.left >= 0 && r.right <= innerWidth, r.bottom <= innerHeight]).to.deep.equal([true, true, true, true]); // prettier-ignore
      expect([b.getAttribute('aria-pressed'), b.getAttribute('aria-label'), b.textContent]).to.deep.equal(['true', 'Scene beam: 1 thermal neutron every 0.75 s at 1×', 'Scene beam']); // prettier-ignore
      expect(line()).to.equal('On: the scene emits 1 thermal neutron every 0.75 s at 1×. Stop it to watch what it made settle and decay.'); // prettier-ignore
      const told = record(document, sb.SCENE_BEAM_EVENT);
      b.focus();
      b.click();
      await settle();
      expect([sent, toggle()?.getAttribute('aria-pressed'), sb.sceneBeamOn()]).to.deep.equal([[['sceneBeam', { on: false }]], 'false', false]); // prettier-ignore
      expect(line()).to.match(/^Stopped: no new particles arrive, and what the beam made settles and decays\. The Spark still fires one burst\.$/); // prettier-ignore
      expect([told, el.popover, document.activeElement === toggle()]).to.deep.equal([[{ on: false }], 'source', true]); // prettier-ignore
      toggle()?.click();
      await settle();
      expect([sent.at(-1), toggle()?.getAttribute('aria-pressed')]).to.deep.equal([['sceneBeam', { on: true }], 'true']); // prettier-ignore
      toggle()?.click();
      await settle();
      expect(toggle()?.getAttribute('aria-pressed')).to.equal('false');
      epoch++; // a reset: the kernel's beam is on again
      bridge.lastEpoch = epoch;
      notifySnapshot(/** @type {any} */ ({ epoch }));
      await settle();
      expect([toggle()?.getAttribute('aria-pressed'), sb.sceneBeamOn()]).to.deep.equal(['true', true]); // prettier-ignore
      await load(null);
      expect([toggle(), sb.setSceneBeam(false, document), sent.length]).to.deep.equal([null, false, 3]); // prettier-ignore
    });
});
