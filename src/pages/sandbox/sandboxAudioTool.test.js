/**
 * The Tool_Channel's page wiring (task 32.2; design §35) over the fake
 * AudioContext and a recording sim client: each Tool hook reaches its tool
 * voice once. A grab (`createPointerTraps`) ticks; each Snapshot sets the
 * one tether hum from the strongest held Trap's |F|/cap (the Tether model),
 * and none sounds with no Trap held; a release ticks, and the last release
 * fades the hum; a Slingshot fire (`aimRelease`) swoops; a placement and an
 * erase blip the element's Element_Note. With audio off nothing sounds and
 * no engine is made. The audio posts no Command: only the Tools' own `trap`
 * and `impulse` Commands go out.
 *
 * **Validates: Requirements 42.9, 42.10, 42.11, 42.13**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { notifySnapshot } from '#sim/snapshotTick.js';
import { createPointerTraps } from '#sim/trapToolPointers.js';
import { TOOLS } from '#sim/trapToolRegistry.js';
import { createAudioEngine } from '#utils/audioEngine.js';
import { elementNote } from '#utils/audioElement.js';
import { fakeAudioContext, nodesOf } from '#utils/audioTestKit.js';
import { humPitch } from '#utils/audioToolTones.js';
import { aimRelease } from '#pages/sandbox/sandboxFieldAim.js';
import { createPlacer } from '#pages/sandbox/sandboxFieldPlace.js';
import { createEraser } from '#pages/sandbox/sandboxFieldErase.js';
import { bindToolAudio, heldFraction } from '#pages/sandbox/sandboxAudioTool.js';

const BOX = [2000, 2000, 0];
/** Atom 1 sits 30 pm from its tweezer target (|F|/cap 0.4), atom 2 200 pm from its (capped: 1). */
const ATOMS = [
  { id: 1, x: 30, y: 0, z: 0, vx: 0, vy: 0, mass: 1 },
  { id: 2, x: 600, y: 0, z: 0, vx: 0, vy: 0, mass: 1 },
];
let unbind = () => {};
afterEach(() => {
  unbind();
  bridge.client = null;
  SimState.aimState = null;
});

/** Bind over an enabled engine on the fake context; `audio` is SimState.audioEnabled's stand-in. */
function setup(audio = true) {
  const posted = /** @type {any[]} */ ([]);
  bridge.client = createSimClient(
    { post: ({ seq, ...m }) => posted.push(m), on: () => {} },
    { shared: false },
  );
  const ctx = fakeAudioContext();
  const engine = createAudioEngine({ createContext: () => /** @type {any} */ (ctx), softStart: 0 });
  engine.enable();
  const traps = createPointerTraps();
  let made = 0;
  const deps = { engine: () => (made++, engine), held: traps.views, atoms: () => ATOMS };
  unbind = bindToolAudio({ ...deps, on: () => audio });
  const oscs = () => nodesOf(ctx, 'oscillator');
  return { ctx, engine, traps, posted, oscs, made: () => made };
}
const snap = () => notifySnapshot(/** @type {any} */ ({ box: BOX }));
const start = (/** @type {any} */ o) => o.frequency.calls.find((c) => c[0] === 'set')[1];

test('heldFraction: the strongest held Trap’s |F|/cap, null with none measurable', () => {
  const t = (id = 1, x = 0) => ({ ...TOOLS.tweezer, ids: [id], target: { x, y: 0 } });
  const traps = /** @type {any[]} */ ([t(1), t(2, 400)]);
  assert.ok(Math.abs(heldFraction([traps[0]], ATOMS, BOX) - 0.4) < 1e-12, '30 pm × k / cap');
  assert.equal(heldFraction(traps, ATOMS, BOX), 1, 'the split: the stronger pull (capped)');
  assert.equal(heldFraction([], ATOMS, BOX), null);
  assert.equal(heldFraction([t(7)], ATOMS, BOX), null, 'its atom is gone');
  assert.equal(heldFraction([t(1, NaN)], ATOMS, BOX), null, 'no target yet');
});

test('every hook plays one tool sound; the Snapshots drive one hum; the audio sends no Command', () => {
  const { traps, posted, oscs, engine } = setup();
  const step = (/** @type {() => void} */ act) => {
    const [n, p] = [oscs().length, posted.length];
    act();
    return { made: oscs().slice(n), sent: posted.slice(p).map((m) => m.type) };
  };
  snap();
  assert.equal(oscs().length, 0, 'no Trap held: no hum');
  let r = step(() => traps.grab('p1', TOOLS.tweezer, 1, { x: 0, y: 0 }));
  assert.deepEqual(
    [r.made.length, r.sent],
    [1, ['trap']],
    'a grab: one tick (and the Tool’s trap)',
  );
  r = step(snap);
  assert.deepEqual([r.made.length, r.sent], [1, []], 'the hum starts on the next Snapshot');
  const [hum] = r.made;
  assert.equal(start(hum), humPitch(0.4), 'pitched by |F|/cap');
  r = step(() => traps.grab('p1', TOOLS.tweezer, 1, { x: 0, y: 0 }));
  assert.deepEqual([r.made.length, r.sent], [0, ['trap']], 'a re-target is no new grab: no tick');
  r = step(() => traps.grab('p2', TOOLS.tweezer, 2, { x: 400, y: 0 }));
  assert.equal(r.made.length, 1, 'the second finger ticks');
  r = step(snap);
  assert.deepEqual([r.made.length, r.sent], [0, []], 'one hum for both Traps');
  r = step(() => traps.release('p1'));
  assert.deepEqual([r.made.length, r.sent, hum.stops.length], [1, ['trap'], 0], 'p2 still holds');
  r = step(() => traps.release('p2'));
  assert.deepEqual([r.made.length, hum.stops.length], [1, 1], 'the last release fades the hum');
  r = step(snap);
  assert.equal(r.made.length, 0);
  SimState.aimState = /** @type {any} */ ({
    ...{ ids: new Set([1]), comPx: { x: 100, y: 100 }, curPx: { x: 60, y: 100 } },
    ...{ frac: 0.5, kickKjMol: 24 },
  });
  r = step(() => aimRelease());
  assert.deepEqual([r.made.length, r.sent], [1, ['impulse']], 'a fire: one swoop');
  assert.ok(r.made[0].frequency.calls.some((c) => c[0] === 'exp' && c[1] > start(r.made[0])));
  const place = createPlacer({
    toSlab: (p) => ({ ...p, z: 0 }),
    armed: () => ({ symbol: 'O', charge: 0 }),
    spawn: () => ({ id: 9 }),
  });
  r = step(() => place({ x: 1, y: 1 }));
  assert.deepEqual([r.made.length, start(r.made[0])], [1, elementNote('O')], 'a place: O’s note');
  const atomOf = (/** @type {number} */ id) => ({ id, symbol: 'Cl', mass: 35.45 });
  const erase = createEraser({ moleculeOf: () => [5], atomOf, remove: () => {} });
  r = step(() => erase(5, 0));
  assert.deepEqual([r.made.length, start(r.made[0])], [1, elementNote('Cl', 35.45)], 'an erase');
  const tool = engine.bus.channel.tool;
  const feeds = (/** @type {any} */ n) => n === tool || n.outputs.some(feeds);
  assert.ok(oscs().every(feeds), 'every sound on the Tool_Channel');
  assert.deepEqual(new Set(posted.map((m) => m.type)), new Set(['trap', 'impulse']));
});

test('with audio off nothing sounds and no engine is made; turning it off stops the hum', () => {
  const off = setup(false);
  off.traps.grab('p1', TOOLS.tweezer, 1, { x: 0, y: 0 });
  snap();
  off.traps.release('p1');
  assert.deepEqual([off.oscs().length, off.made()], [0, 0]);
  unbind();
  let audio = true;
  const on = setup();
  unbind();
  const deps = { engine: () => on.engine, held: on.traps.views, atoms: () => ATOMS };
  unbind = bindToolAudio({ ...deps, on: () => audio });
  on.traps.grab('p1', TOOLS.tweezer, 1, { x: 0, y: 0 });
  snap();
  const hum = on.oscs().at(-1);
  audio = false;
  snap();
  assert.deepEqual([hum.stops.length, on.oscs().length], [1, 2], 'stopped; nothing new');
});
