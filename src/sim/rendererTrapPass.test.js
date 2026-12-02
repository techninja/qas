/**
 * Trap visualization pass and its data (canvas-first-ui task 19.7; design
 * §13, §20): `heldTraps()` of a real Trap tool lists each held Trap's Tool,
 * ids, spring, damping, last posted target and target velocity, and the
 * External_Work at the grab; `drawTraps` draws a tweezer Tether from the
 * trapped atom and a Force_Hand Tether from the molecule's centre of mass to
 * the target through the drawn view's transform in the 2D and 3D views, with
 * the field hint and the force and work readouts inside the canvas, holds
 * still under reduced motion, skips a Trap whose atoms are gone, and posts
 * no Command. The bridge is a real simClient over a recording port.
 * **Validates: Requirements 24.1, 24.2, 24.5, 24.6, 24.7, 24.8, 24.9, 24.12**
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { OBS, OBS_LEN } from '#sim/wasmBridgeViews.js';
import { buildView } from '#sim/renderView.js';
import { worldToScreen } from '#sim/renderTransform.js';
import { TOOLS, createTrapTool } from '#sim/trapTool.js';
import { TOOL_COLOURS, drawTraps, formatTrapReadout } from '#sim/rendererTrap.js';

const CANVAS = { width: 900, height: 520 };
const ATOMS = [
  { id: 1, symbol: 'O', mass: 15.999, x: 1000, y: 600, z: 120, vx: 0.5, vy: 0 },
  { id: 2, symbol: 'H', mass: 1.008, x: 1080, y: 640, z: 100, vx: 1, vy: 2 },
  { id: 3, symbol: 'H', mass: 1.008, x: 940, y: 660, z: 140, vx: -1, vy: 0 },
  { id: 4, symbol: 'N', mass: 14.007, x: 400, y: 300, z: -150, vx: 0, vy: 0 },
];
const close = (a, b, msg) =>
  assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg}: ${a} ≉ ${b}`);
const storage = () => ({ getItem: () => null, setItem: () => {} });

/** A 2D context that records every call and property set. */
function recorder() {
  const ops = [];
  const measureText = (s) => ({ width: 6.6 * String(s).length });
  const ctx = new Proxy(/** @type {Record<string | symbol, any>} */ ({}), {
    get: (t, k) =>
      k === 'measureText' ? measureText : k in t ? t[k] : (...a) => ops.push([k, ...a]),
    set: (t, k, v) => ((t[k] = v), ops.push(['set', k, v]), true),
  });
  return { ctx: /** @type {any} */ (ctx), ops };
}

/** A Trap tool on a recording bridge, External_Work 1.2 kJ/mol at the grabs, and a fake clock. */
function setup() {
  const posted = [];
  bridge.client = createSimClient(
    { post: ({ seq, ...m }) => posted.push(m), on: () => {} },
    { shared: false },
  );
  const obs = new Float64Array(OBS_LEN);
  obs[OBS.EXT_WORK] = 1.2;
  Object.assign(bridge, { ready: true, obs });
  const clock = { t: 0, timers: new Map(), next: 1 };
  const hand = {
    now: () => clock.t,
    timer: {
      set: (fn) => (clock.timers.set(clock.next, fn), clock.next++),
      clear: (h) => clock.timers.delete(h),
    },
    speed: () => ({ timeScale: 1, cap: 62 }),
    massOf: (t) => [t].flat().reduce((m, id) => m + ATOMS.find((a) => a.id === id).mass, 0),
  };
  const tt = createTrapTool({ storage: storage(), fallback: 'tweezer', hand });
  return { posted, clock, tt };
}

beforeEach(() => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 600, pxPerPm: 0.41 });
  SimState.atoms = ATOMS.map((a) => ({ ...a }));
});
afterEach(() => Object.assign(bridge, { client: null, ready: false, obs: null }));

test('heldTraps: Tool, ids, spring, damping, last target and velocity, External_Work at the grab', () => {
  const { posted, clock, tt } = setup();
  assert.equal(tt.grabAtom('p1', 4, { x: 700, y: 300 }), 0);
  tt.moveTrap('p1', { x: 710, y: 305 });
  const T = TOOLS.tweezer;
  const tweezer = {
    trapId: 0,
    toolId: 'tweezer',
    ids: [4],
    k: T.k,
    cap: T.cap,
    c: 0,
    workAtGrab: 1.2,
  };
  assert.deepEqual(tt.heldTraps(), [
    { ...tweezer, target: { x: 710, y: 305 }, vTarget: { vx: 0, vy: 0 } },
  ]);
  tt.heldTraps()[0].target.x = -1; // a copy: the held Trap is unchanged
  assert.equal(tt.heldTraps()[0].target.x, 710);
  tt.selectTool('hand');
  bridge.obs[OBS.EXT_WORK] = 2;
  assert.equal(tt.grabMolecule('p2', [1, 2, 3], { x: 1050, y: 600 }), 1);
  clock.t = 20;
  tt.moveTrap('p2', { x: 1068, y: 600 });
  const sent = posted.at(-1);
  const [, hand] = tt.heldTraps();
  assert.deepEqual(
    [hand.toolId, hand.ids, hand.c, hand.workAtGrab],
    ['hand', [1, 2, 3], sent.c, 2],
  );
  assert.deepEqual(
    [hand.target, hand.vTarget],
    [
      { x: 1068, y: 600 },
      { vx: sent.vx, vy: sent.vy },
    ],
  );
  assert.ok(sent.vx > 0);
  clock.timers.forEach((fn) => fn()); // the pointer stopped: zero target velocity re-sent
  assert.deepEqual(posted.at(-1).vx, 0);
  assert.deepEqual(tt.heldTraps()[1].vTarget, { vx: 0, vy: 0 });
  tt.releaseTrap('p1');
  assert.deepEqual(
    tt.heldTraps().map((h) => h.trapId),
    [1],
  );
  bridge.client = null; // before the worker: a grab is not held
  assert.equal(tt.grabAtom('p3', 4, { x: 0, y: 0 }), null);
  assert.equal(tt.heldTraps().length, 1);
});

for (const mode of ['ortho', 'persp']) {
  test(`drawTraps (${mode}): Tethers from the atom and the centre of mass, hints, readouts, no Command`, () => {
    const { posted, tt } = setup();
    tt.grabAtom('p1', 4, { x: 700, y: 300 }); // 300 pm: capped, 50 pN
    tt.selectTool('hand');
    tt.grabMolecule('p2', [1, 2, 3], { x: 1050, y: 600 });
    SimState.view = { mode, locality: 1, zoom: 1.5, panX: 40, panY: -30 };
    const view = buildView(CANVAS);
    const g = {
      view,
      worldById: new Map(SimState.atoms.map((a) => [a.id, a])),
      ...{ w: 900, h: 520 },
    };
    const { ctx, ops } = recorder();
    const sentBefore = posted.length;
    const traps = [...tt.heldTraps(), { ...tt.heldTraps()[0], trapId: 9, ids: [999] }];
    const drawn = drawTraps(ctx, g, { traps, work: 3.5, now: 250, still: false });
    assert.equal(posted.length, sentBefore, 'the pass sends no Command');
    assert.deepEqual(
      drawn.map((d) => d.trap.trapId),
      [0, 1],
      'the Trap with no atoms is skipped',
    );
    const [tw, hd] = drawn;
    // The single Trap starts at the drawn atom and ends at the target at the atom's depth.
    const n4 = view.byId.get(4);
    close(tw.a.x, n4._sx, 'anchor x');
    close(tw.a.y, n4._sy, 'anchor y');
    const [bx, by] = worldToScreen(view.xf, 700, 300, n4._wz);
    close(tw.b.x, bx, 'target x');
    close(tw.b.y, by, 'target y');
    assert.deepEqual([tw.force.frac, tw.tether.colour], [1, TOOL_COLOURS.tweezer]);
    // The group Trap starts at the mass-weighted centre of mass.
    const M = 15.999 + 2 * 1.008;
    const com = ['x', 'y', 'z'].map(
      (k) => ATOMS.slice(0, 3).reduce((s, a) => s + a.mass * a[k], 0) / M,
    );
    const [cx, cy] = worldToScreen(view.xf, com[0], com[1], com[2]);
    close(hd.a.x, cx, 'centre of mass x');
    close(hd.a.y, cy, 'centre of mass y');
    assert.equal(hd.tether.colour, TOOL_COLOURS.hand);
    // Colours, the hint, and the readouts are on the canvas, inside it.
    const sets = (key) => ops.filter((o) => o[0] === 'set' && o[1] === key).map((o) => o[2]);
    for (const c of [TOOL_COLOURS.tweezer, TOOL_COLOURS.hand])
      assert.ok(sets('strokeStyle').includes(c), c);
    assert.ok(
      sets('lineDashOffset').some((v) => v !== 0),
      'the hand dashes march',
    );
    const texts = ops.filter((o) => o[0] === 'fillText');
    const hdText = formatTrapReadout(hd.force.mag, 3.5 - 1.2);
    assert.deepEqual(
      texts.map((o) => o[1]),
      ['50 pN', 'ΔW +2.3 kJ/mol', hdText.force, hdText.work],
    );
    assert.match(hdText.force, / [pn]N$/);
    for (const [, , x, y] of texts)
      assert.ok(x >= 0 && x <= 900 && y >= 0 && y <= 520, `text at ${x}, ${y}`);
    assert.ok(
      sets('font').every((f) => /\b11px\b/.test(f)),
      'an 11 px readout',
    );
  });
}

test('drawTraps holds still under reduced motion and draws nothing without Traps', () => {
  const { tt } = setup();
  tt.selectTool('hand');
  tt.grabAtom('p1', 4, { x: 450, y: 300 });
  SimState.view = { mode: 'ortho', locality: 1 };
  const g = {
    view: buildView(CANVAS),
    worldById: new Map(SimState.atoms.map((a) => [a.id, a])),
    w: 900,
    h: 520,
  };
  const frame = (now, still) => {
    const { ctx, ops } = recorder();
    drawTraps(ctx, g, { traps: tt.heldTraps(), work: 1.2, now, still });
    return ops;
  };
  assert.deepEqual(frame(0, true), frame(333, true), 'reduced motion: the same frame at any time');
  assert.notDeepEqual(frame(0, false), frame(333, false), 'animated otherwise');
  const { ctx, ops } = recorder();
  assert.deepEqual(drawTraps(ctx, g, { traps: [] }), []);
  assert.equal(ops.length, 0);
});
