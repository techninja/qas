/**
 * The Force_Hand bond break of the audio feedback clips (`audioClips.js`,
 * canvas-first-ui task 17.6). A scripted pointer drives the page's own Trap
 * path, `createPointerTraps` (`trapToolPointers.js`: grab → move → release,
 * with the Force_Hand's damping and pointer velocity from `trapToolHand.js`),
 * whose `trap` Commands `wasmSetTrap` posts through `bridge.client`; here
 * that client hands each Command to the Sim_Worker core before the next
 * frame, as the worker applies messages at a frame boundary.
 *
 * The pointer grabs the lighter atom of the scene's first bond (the H of
 * HCl) where it is drawn, drags away from its partner along the bond at
 * HAND.pxPerS screen px per wall second for HAND.pull s, holds still for
 * HAND.hold s (the hand's settle zeroes the target velocity), and lets go.
 * While it holds, `fracs[f]` is the Trap's |F|/cap at the Snapshot frame f
 * sees, from the Tether pass's model, for the Tool_Channel's tether hum
 * (task 32.2; the clip page plays the grab and release ticks and the hum).
 * @module scripts/diag/audioClipsHand
 */
import { bridge } from '#sim/wasmBridgeState.js';
import { createPointerTraps } from '#sim/trapToolPointers.js';
import { TOOLS } from '#sim/trapToolRegistry.js';
import { trapAnchor, trapForce } from '#sim/rendererTrapModel.js';
import { ATOM_STRIDE, ATOM_F, EVENT_STRIDE } from '#sim/simProtocolLayout.js';

/** The drag: scene, grab time (s), pull and hold durations (s), pointer speed (px/s). */
export const HAND = Object.freeze({
  scene: 'mol_hcl',
  grabAt: 2.5,
  pull: 1.2,
  hold: 0.5,
  pxPerS: 150,
});
const POINTER = 1;

/** Atom `id` of `snap`: position (pm), velocity (pm/fs) and mass (u), or null. */
function atomOf(snap, id) {
  for (let k = 0; k < snap.nAtoms; k++) {
    const o = k * ATOM_STRIDE;
    if (snap.atoms[o + ATOM_F.ID] !== id) continue;
    const [x, y, z] = snap.atoms.subarray(o + ATOM_F.X, o + ATOM_F.X + 3);
    const [vx, vy] = snap.atoms.subarray(o + ATOM_F.VX, o + ATOM_F.VX + 2);
    return { id, x, y, z, vx, vy, mass: snap.atoms[o + ATOM_F.MASS] };
  }
  return null;
}

/** True when `snap` carries a broken-bond event of atoms `a` and `b`. */
function broke(snap, a, b) {
  for (let e = 0; e < snap.nEvents; e++) {
    const [i, j, kind] = snap.events.subarray(e * EVENT_STRIDE, (e + 1) * EVENT_STRIDE);
    if (kind === -1 && ((i === a && j === b) || (i === b && j === a))) return true;
  }
  return false;
}

/** Minimum-image difference along a periodic side `L`. */
const mic = (d, L) => (L > 0 ? d - L * Math.round(d / L) : d);

/**
 * The atom to grab and the unit drag direction (away from its partner) of
 * the first bond in `snap`.
 */
function pickGrab(snap) {
  if (!snap.nBonds) throw new Error('the Force_Hand scene has no bond to break');
  const [a, b] = [0, 1].map((k) => atomOf(snap, snap.bonds[k]));
  const [grab, other] = a.mass <= b.mass ? [a, b] : [b, a];
  const [dx, dy] = [mic(grab.x - other.x, snap.box[0]), mic(grab.y - other.y, snap.box[1])];
  const d = Math.hypot(dx, dy) || 1;
  return { grab, other, u: { x: dx / d, y: dy / d } };
}

/**
 * The per-frame pointer of the drag. `before(f, snap, submit)` runs before
 * frame f is stepped, with the newest Snapshot and the core's `submit`.
 * @param {{ fps: number, ppm: number }} o  frame rate and drawn px per pm
 */
export function createHandDrag({ fps, ppm }) {
  const [grabF, pullF] = [Math.round(HAND.grabAt * fps), Math.round(HAND.pull * fps)];
  const releaseF = grabF + pullF + Math.round(HAND.hold * fps);
  const step = HAND.pxPerS / ppm / fps; // world pm per frame
  let wall = 0;
  /** @type {{ fn: () => void, at: number }[]} */
  const timers = [];
  const drop = (h) => timers.includes(h) && timers.splice(timers.indexOf(h), 1);
  const set = (fn, ms) => {
    const h = { fn, at: wall + ms };
    timers.push(h);
    return h;
  };
  /** @type {Map<number, number>} */
  const masses = new Map();
  const massOf = (t) => [t].flat().reduce((m, id) => m + Math.max(masses.get(id) ?? 1, 1), 0);
  const traps = createPointerTraps({ now: () => wall, timer: { set, clear: drop }, massOf });
  let at = { x: 0, y: 0 };
  let u = { x: 0, y: 0 };
  /** What the pointer did and when the bond broke (frames; the Snapshot after frame f is f). */
  const log = /** @type {Record<string, any>} */ ({ tool: TOOLS.hand.name, ...HAND });
  /** @type {number[]} the held Trap's |F|/cap by frame */
  const fracs = [];
  return {
    log,
    fracs,
    /** @param {number} f @param {any} snap @param {(cmd: any) => void} submit */
    before(f, snap, submit) {
      wall = (f * 1000) / fps;
      if (log.grabbed && log.breakFrame === undefined && broke(snap, log.grabbed, log.partner))
        log.breakFrame = f - 1;
      const page = bridge.client;
      bridge.client = /** @type {any} */ ({ send: (type, p) => submit({ type, ...p }) });
      try {
        for (const t of timers.filter((x) => x.at <= wall)) drop(t) && t.fn();
        if (f === grabF) {
          const g = pickGrab(snap);
          for (const a of [g.grab, g.other]) masses.set(a.id, a.mass);
          [at, u] = [{ x: g.grab.x, y: g.grab.y }, g.u];
          const trapId = traps.grab(POINTER, TOOLS.hand, g.grab.id, at);
          Object.assign(log, { grabbed: g.grab.id, partner: g.other.id, trapId, grabFrame: f });
        } else if (f > grabF && f <= grabF + pullF) {
          at = { x: at.x + u.x * step, y: at.y + u.y * step };
          traps.move(POINTER, at);
        } else if (f === releaseF) {
          traps.release(POINTER);
          Object.assign(log, { releaseFrame: f, pulledPm: Math.round(step * pullF) });
        }
        const v = traps.views()[0];
        const anchor =
          v && trapAnchor(v.ids, new Map([[v.ids[0], atomOf(snap, v.ids[0])]]), snap.box);
        if (anchor) fracs[f] = trapForce(v, anchor, snap.box).frac;
        if (v && f === grabF) log.dampingC = v.c;
        if (v)
          log.peakTargetV = Math.max(log.peakTargetV ?? 0, Math.hypot(v.vTarget.vx, v.vTarget.vy));
      } finally {
        bridge.client = page;
      }
    },
  };
}
