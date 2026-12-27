/**
 * The Tool_Channel's page wiring (canvas-first-ui task 32.2; design §35; Req
 * 42.9–42.13): the Tool hooks to the tool voices (`audioTool.js`) of the
 * page's Audio_Engine.
 *
 * - A new grab (`onTrapGrab`, trapToolPointers.js) ticks; a release
 *   (`onTrapRelease`) ticks and, with no Trap left, fades the tether hum.
 * - A Slingshot fire (`onLaunch`, sandboxFieldAim.js) swoops by its Kick_Energy.
 * - A placement (`onAtomPlaced`, task 30.1) blips the placed element; an
 *   erase (`onAtomErased`, task 30.2) blips its first erased atom, downward.
 *   A composition change the Sim_Worker queued (`onCompositionChange`,
 *   subatomic task 1.13) blips the atom's element, upward for an add.
 * - Each Snapshot sets the tether hum from the held Traps (`heldFraction`):
 *   |F|/cap from the Tether pass's own model (`rendererTrapModel.js`) over
 *   the mirrored atoms. Several Traps (the two-atom split) share one hum at
 *   the strongest Trap's fraction: one quiet voice, so two near pitches never
 *   beat, and the pull that matters most sets the pitch.
 *
 * While audio is off nothing sounds and no engine or AudioContext is made;
 * a Snapshot with audio off stops any hum. Reads the hooks, the held Traps
 * and the Snapshot only; sends no Command (Req 42.13).
 * @module pages/sandbox/sandboxAudioTool
 */
import SimState from '#store/SimState.js';
import { onSnapshot } from '#sim/snapshotTick.js';
import { trapAnchor, trapForce } from '#sim/rendererTrapModel.js';
import { onTrapGrab, onTrapRelease } from '#sim/trapTool.js';
import { onLaunch } from '#pages/sandbox/sandboxFieldAim.js';
import { onAtomPlaced } from '#pages/sandbox/sandboxFieldPlace.js';
import { onAtomErased } from '#pages/sandbox/sandboxFieldErase.js';
import { onCompositionChange } from '#sim/inspectorCompButtons.js';
import { symbolOf } from '#sim/nuclideFormat.js';
import { pointerTrapTool } from '#pages/sandbox/sandboxFieldPointer.js';
import { audioEngine, snapshotAudio } from '#utils/audioSynth.js';
import { createToolAudio } from '#utils/audioTool.js';

/** @typedef {import('#sim/trapToolHeld.js').TrapView} TrapView */

/**
 * The strongest held Trap's force fraction |F|/cap in [0, 1], as the Tether
 * draws it, or null when no held Trap has an atom in `atoms` and a target.
 * @param {readonly TrapView[]} traps
 * @param {readonly { id: number }[] | null | undefined} atoms  the mirrored Snapshot atoms
 * @param {readonly number[]} box  [W, H, D] pm
 * @returns {number | null}
 */
export function heldFraction(traps, atoms, box) {
  if (!traps.length) return null;
  const want = new Set(traps.flatMap((t) => t.ids));
  const byId = new Map();
  for (const a of atoms ?? []) if (want.has(a.id)) byId.set(a.id, a);
  let f = /** @type {number | null} */ (null);
  for (const t of traps) {
    const anchor = trapAnchor(t.ids, byId, box);
    if (!anchor || !Number.isFinite(t.target.x) || !Number.isFinite(t.target.y)) continue;
    f = Math.max(f ?? 0, trapForce(t, anchor, box).frac);
  }
  return f;
}

/**
 * Bind the Tool hooks and the Snapshot tick to the tool voices.
 * @param {{ engine?: () => ReturnType<typeof import('#utils/audioEngine.js').createAudioEngine>,
 *   held?: () => TrapView[], atoms?: () => readonly { id: number }[] | null | undefined,
 *   on?: () => boolean }} [deps]
 *   the engine (default the page's), the held Traps (the page Trap tool's), the mirrored
 *   atoms (SimState's), and whether audio is on (`SimState.audioEnabled`)
 * @returns {() => void} unbind
 */
export function bindToolAudio(deps = {}) {
  const { engine = audioEngine, held = () => pointerTrapTool().heldTraps() } = deps;
  const { atoms = () => SimState.atoms, on = () => SimState.audioEnabled } = deps;
  const consonance = () => snapshotAudio();
  /** @type {ReturnType<typeof createToolAudio> | null} */
  let voices = null;
  const tool = () => (on() ? (voices ??= createToolAudio(engine(), { consonance })) : null);
  const offs = [
    onTrapGrab(() => tool()?.grabTick()),
    onTrapRelease(() => {
      tool()?.releaseTick();
      if (!held().length) voices?.tetherHum(null);
    }),
    onLaunch((k) => tool()?.launchSwoop(k.energy)),
    onAtomPlaced((p) => tool()?.placeBlip(p.symbol)),
    onAtomErased(({ atoms: [a] }) => {
      const { symbol, mass } = /** @type {{ symbol?: string, mass?: number }} */ (a ?? {});
      if (symbol) tool()?.eraseBlip(symbol, mass);
    }),
    onCompositionChange(({ op, comp }) => {
      const el = symbolOf(comp.z);
      if (op[0] === '+') tool()?.placeBlip(el);
      else tool()?.eraseBlip(el);
    }),
    onSnapshot((snap) => {
      if (!on()) return void voices?.reset();
      const traps = held();
      if (!traps.length && !voices?.humming) return;
      tool()?.tetherHum(heldFraction(traps, atoms(), snap?.box ?? [0, 0, 0]));
    }),
  ];
  return () => offs.forEach((off) => off());
}
