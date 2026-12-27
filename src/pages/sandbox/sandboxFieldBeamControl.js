/**
 * The Beam_Control in the Radiation context (subatomic-expansion tasks 15.5
 * and 15.15; Req 52.4, 52.5, 58.1–58.4; design Components 28, 30, D30,
 * OD30, OD36): the scene beam's on/off and the handoff from its modelled kind
 * and energy presets to the Radiation Tool's aimed nucleon source.
 *
 * - Where: the source palette's Beam control section
 *   (`sandboxFieldRadiationNeutron.js`), only while the loaded scene has a
 *   scene beam (`Ignition::Beam`: the scene meta's `ignition.type` 'beam',
 *   `SimState.currentIgnition`). It is no Toolbar button, so the Radiation
 *   group keeps its four members for canvas-first-ui task 38's accordion.
 * - Presets and aim (task 15.15): the section marks only the modelled
 *   neutron and proton source presets with `data-beam-preset`. Choosing one
 *   first stops the scene beam here, then the source palette arms it; a drag
 *   in the box uses the Radiation Tool's existing aim and its placed source
 *   emits through `emitNucleon`.
 * - What: a caption, one 44 px toggle "Scene beam", `aria-pressed` while the
 *   beam emits and named with its source ("1 thermal neutron every 0.75 s at
 *   1×"), and a line saying what on and stopped mean. A tap sends the
 *   Scene_Beam_Switch, `sceneBeam { on }`, fire-and-forget: the worker
 *   applies it at its next frame boundary and logs it frame-stamped, so the
 *   CLI replays the session (D30).
 * - State: every load starts with the beam on (the kernel's
 *   `scene_beam_on`), so the page keeps only the client and the epoch it
 *   was stopped in.
 * - SCENE_BEAM_EVENT on the document (detail `{ on }`) tells the palette,
 *   which re-renders, and the Detector_Plot, which anchors on a stop (Req
 *   52.5). The palette also re-renders on a load and a new epoch, which may
 *   bring or take away the beam.
 * @module pages/sandbox/sandboxFieldBeamControl
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { onSnapshot } from '#sim/snapshotTick.js';
import { PARTICLE_KINDS } from '#sim/simProtocolLayout.js';
import { FRAMES_PER_S } from '#pages/sandbox/sandboxFieldUnits.js';

/** Fired on the document when the scene beam is switched; detail `{ on }`. */
export const SCENE_BEAM_EVENT = 'scenebeamchange';
/** The visible text of the toggle and its row's name. */
export const SCENE_BEAM_TEXT = 'Scene beam';

/** The client and its epoch in which the beam was stopped, or null. */
const state = { off: /** @type {{ client: unknown, epoch: number } | null} */ (null) };
const epochNow = () => ({ client: bridge.client, epoch: typeof bridge.client?.epoch === 'function' ? bridge.client.epoch() : bridge.lastEpoch }); // prettier-ignore
/** Send the Command, fire and forget. @param {{ on: boolean }} args */
const sendSwitch = (args) => bridge.client?.send?.('sceneBeam', args);

/** The loaded scene's beam (the scene meta `ignition`), or null for a scene without one. */
export const sceneBeamMeta = () => {
  const ig = /** @type {any} */ (SimState.currentIgnition);
  return ig?.type === 'beam' ? ig : null;
};

/** Whether the loaded scene's beam emits: true unless it was stopped in this epoch. */
export const sceneBeamOn = () => {
  const [off, now] = [state.off, epochNow()];
  return !off || off.client !== now.client || !Object.is(off.epoch, now.epoch);
};

/** What the beam emits, e.g. "1 thermal neutron every 0.75 s at 1×". @param {any} ig */
export function beamText(ig) {
  const kind = PARTICLE_KINDS[ig.el_a] ?? 'particle';
  const energy = ig.mode === 'mono' ? `${Number(ig.energy_kj) / 1e3} MeV` : ig.mode === 'ambe' ? 'Am-Be' : ig.mode; // prettier-ignore
  const s = Number((ig.frames / FRAMES_PER_S).toFixed(2));
  return `${ig.count} ${energy} ${kind}${ig.count === 1 ? '' : 's'} every ${s} s at 1×`;
}

/**
 * Switch the loaded scene's beam on or off: send the Command (`send`) and
 * tell the page. False, with nothing sent, when the scene has no beam.
 * @param {boolean} on @param {Document} [doc] @param {(args: { on: boolean }) => unknown} [send]
 */
export function setSceneBeam(on, doc = globalThis.document, send = sendSwitch) {
  if (!sceneBeamMeta()) return false;
  state.off = on ? null : epochNow();
  send({ on });
  doc?.dispatchEvent(new CustomEvent(SCENE_BEAM_EVENT, { detail: { on } }));
  return true;
}

/** @param {Document} doc @param {string} tag @param {Record<string, string>} attrs @param {string} [text] */
function el(doc, tag, attrs, text = '') {
  const n = doc.createElement(tag);
  for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v);
  n.textContent = text;
  return n;
}

/**
 * The palette's scene-beam part: its caption, the toggle and the state line;
 * nothing for a scene without a beam. @param {Document} doc @returns {HTMLElement[]}
 */
export function sceneBeamChildren(doc) {
  const ig = sceneBeamMeta();
  if (!ig) return [];
  const [on, what] = [sceneBeamOn(), beamText(ig)];
  const name = `${SCENE_BEAM_TEXT}: ${what}`;
  const row = el(doc, 'div', { class: 'tb-pal-row', role: 'group', 'aria-label': SCENE_BEAM_TEXT });
  const b = el(doc, 'button', { type: 'button', class: 'tb-pal-centre tb-ray-opt', 'data-scene-beam': '' }); // prettier-ignore
  for (const [a, v] of Object.entries({ 'aria-pressed': String(on), 'aria-label': name, title: name, tabindex: '0' })) b.setAttribute(a, v); // prettier-ignore
  b.append(el(doc, 'span', {}, SCENE_BEAM_TEXT));
  row.append(b);
  const line = on
    ? `On: the scene emits ${what}. Stop it to watch what it made settle and decay.`
    : 'Stopped: no new particles arrive, and what the beam made settles and decays. The Spark still fires one burst.'; // prettier-ignore
  const cap = el(doc, 'p', { class: 'tb-pal-cap tb-ray-cap' }, SCENE_BEAM_TEXT);
  return [cap, row, el(doc, 'p', { class: 'tb-pal-hint', 'data-scene-beam-state': '' }, line)];
}

/**
 * Wire the toggle in the source palette and re-render it (`render`) on a
 * switch, a load and a new epoch; returns the unbind.
 * @param {Document} [doc] @param {() => void} [render]
 */
export function bindSceneBeam(doc = document, render = () => {}) {
  const box = () => doc.querySelector('[data-tb-popover="source"]');
  /** @param {Event} e */
  const onClick = (e) => {
    const target = /** @type {Element} */ (e.target);
    if (target.closest?.('[data-beam-preset]')) {
      if (sceneBeamOn()) setSceneBeam(false, doc);
      return; // the source-palette listener arms the preset and closes the palette
    }
    const b = target.closest?.('[data-scene-beam]');
    if (!b) return;
    const held = doc.activeElement === b;
    setSceneBeam(!sceneBeamOn(), doc);
    if (held) /** @type {HTMLElement | null | undefined} */ (box()?.querySelector('[data-scene-beam]'))?.focus(); // prettier-ignore
  };
  const at = box();
  at?.addEventListener('click', onClick, true); // stop before the palette arms a replacement beam
  doc.addEventListener(SCENE_BEAM_EVENT, render);
  doc.addEventListener('preset-loaded', render);
  let epoch = /** @type {number | null} */ (null);
  const off = onSnapshot((snap) => {
    if (!snap || snap.epoch === epoch) return;
    epoch = snap.epoch;
    render();
  });
  return () => {
    at?.removeEventListener('click', onClick, true);
    doc.removeEventListener(SCENE_BEAM_EVENT, render);
    doc.removeEventListener('preset-loaded', render);
    off();
  };
}
