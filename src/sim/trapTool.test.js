/**
 * Trap tools: the Tool registry (grab Tools, the Force_Hand, the Slingshot)
 * and its `ui.tool` persistence over a device default, the exact `trap`
 * Commands of an atom grab, a molecule grab, a move and a release, the
 * Force_Hand's damping and pointer-velocity target, no Trap under the
 * Slingshot, and per-pointer trap-id allocation and exhaustion. The bridge
 * is stubbed with a real simClient over a port that records every posted
 * message; the Force_Hand gets a fake clock, timer, and masses.
 * **Validates: Requirements 4.3, 4.4, 6.1, 6.7, 7.1, 7.2, 27.2, 27.3, 27.5, 27.6, 27.7, 28.6**
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { MAX_TRAPS } from '#sim/wasmBridge.js';
import {
  DEFAULT_TOOL,
  EXPLORE_TOOL,
  SLINGSHOT_TOOL,
  TOOLS,
  TOOL_IDS,
  createTrapTool,
  toolDef,
  toolOf,
} from '#sim/trapTool.js';
import { SETTLE_MS, dampingFor } from '#sim/trapToolHand.js';

const NN_PER_KJ_MOL_PM = 1.66; // 1 kJ/mol/pm ≈ 1.66 nN
const DT_FS = 0.25; // kernel substep (wasm-kernel/src/physics/types.rs DT)
const { tweezer: T, afm: A, hand: H } = TOOLS;
/** Masses (u) by atom id for the Force_Hand's damping. */
const MASS = { 5: 1.008, 6: 15.999, 7: 1.008 };

/** Fake clock, settle timer, speed, and masses for the Force_Hand. */
function handDeps() {
  const clock = { t: 0, timers: new Map(), next: 1 };
  const hand = {
    now: () => clock.t,
    timer: {
      set: (fn, ms) => (
        assert.equal(ms, SETTLE_MS),
        clock.timers.set(clock.next, fn),
        clock.next++
      ),
      clear: (h) => clock.timers.delete(h),
    },
    speed: () => ({ timeScale: 1, cap: 62 }),
    massOf: (t) => [t].flat().reduce((m, id) => m + (MASS[id] ?? 1), 0),
  };
  const settle = () =>
    [...clock.timers.keys()].forEach((h) => (clock.timers.get(h)(), clock.timers.delete(h)));
  return { clock, hand, settle };
}

/** In-memory Web Storage. */
function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

/** Run `fn` collecting console.warn calls; returns [result, warnings]. */
function withWarnings(fn) {
  const warnings = [];
  const warn = console.warn;
  console.warn = (...a) => warnings.push(a);
  try {
    return [fn(), warnings];
  } finally {
    console.warn = warn;
  }
}

/** Stub the page bridge; returns the posted messages without `seq`. */
function attachClient() {
  /** @type {any[]} */
  const posted = [];
  const port = {
    post: (/** @type {any} */ { seq, ...m }) => posted.push(structuredClone(m)),
    on: () => {},
  };
  bridge.client = createSimClient(port, { shared: false });
  return posted;
}

afterEach(() => (bridge.client = null));

test('registry: tweezer cap in piconewtons, AFM cap in the 1–4 nN rupture range', () => {
  assert.deepEqual([DEFAULT_TOOL, T.name, A.name], ['tweezer', 'Optical_Tweezer', 'AFM_Tip']);
  const pN = T.cap * NN_PER_KJ_MOL_PM * 1000;
  assert.ok(pN >= 1 && pN <= 60, `tweezer ${pN} pN`);
  assert.ok(A.cap >= 0.6 && A.cap <= 2.4, `AFM ${A.cap} kJ/mol/pm`);
  for (const t of [T, A]) assert.ok(t.k > 0 && Number.isFinite(t.k));
  assert.equal(toolOf('afm'), A);
  for (const bad of ['slingshot', 'toString', '', null, 3]) assert.equal(toolOf(bad), null);
  // Force_Hand: a sandbox force; tens of nN, ω·DT ≤ 0.1 for ¹H, critical damping (Req 27.1, 27.5–27.7).
  assert.deepEqual([toolOf('hand'), H.name, H.label], [H, 'Force_Hand', 'Force hand']);
  assert.ok(H.cap * NN_PER_KJ_MOL_PM >= 20, `Force_Hand ${H.cap * NN_PER_KJ_MOL_PM} nN`);
  assert.ok(Math.sqrt(H.k / 1.008) * DT_FS <= 0.1, `ω·DT ${Math.sqrt(H.k / 1.008) * DT_FS}`);
  assert.equal(H.zeta, 1);
  assert.ok(!('zeta' in T) && !('zeta' in A), 'the tweezer and the AFM_Tip are undamped');
  assert.deepEqual(TOOL_IDS, [
    ...['explore', 'tweezer', 'afm', 'hand', 'slingshot', 'place', 'erase'],
    ...['source', 'geiger'], // the Radiation Tools (subatomic task 3.13)
  ]);
  for (const [id, name] of [
    ['source', 'Radioactive_Source'],
    ['geiger', 'Geiger_Counter'],
  ])
    assert.deepEqual([toolDef(id)?.name, toolOf(id)], [name, null], 'selectable, no Trap');
  assert.equal(toolDef('slingshot'), SLINGSHOT_TOOL);
  // Explore (task 29.1), Place (task 30.1), and Erase (task 30.2): selectable, with no Trap.
  assert.deepEqual([toolDef('explore'), toolOf('explore')], [EXPLORE_TOOL, null]);
  assert.deepEqual([toolDef('place')?.name, toolOf('place')], ['Place_Tool', null]);
  assert.deepEqual([toolDef('erase')?.name, toolDef('erase')?.label], ['Erase_Tool', 'Erase']);
  assert.equal(toolOf('erase'), null);
  assert.deepEqual([toolDef('hand'), toolDef('bogus')], [H, null]);
});

test('active Tool: the fallback on first load, persisted as ui.tool, restored over it', () => {
  const s = memoryStorage();
  const tt = createTrapTool({ storage: s });
  assert.equal(tt.tool(), T, 'no fallback given: the tweezer');
  assert.equal(createTrapTool({ storage: s, fallback: 'hand' }).tool(), H);
  assert.equal(createTrapTool({ storage: s, fallback: 'slingshot' }).tool(), SLINGSHOT_TOOL);
  assert.equal(s.map.has('ui.tool'), false, 'the device default is not persisted');
  assert.equal(tt.selectTool('afm'), true);
  assert.equal(tt.tool(), A);
  assert.equal(s.map.get('ui.tool'), '"afm"');
  assert.equal(createTrapTool({ storage: s, fallback: 'slingshot' }).tool(), A, 'persisted wins');
  assert.equal(tt.selectTool('bogus'), false);
  assert.deepEqual([tt.tool(), s.map.get('ui.tool')], [A, '"afm"']);
  for (const id of ['slingshot', 'hand']) {
    assert.equal(tt.selectTool(id), true);
    assert.equal(
      createTrapTool({ storage: s, fallback: 'tweezer' }).tool().id,
      id,
      `${id} restored`,
    );
  }
  for (const raw of ['"bogus"', '42', 'not json']) {
    s.map.set('ui.tool', raw);
    const [tool, warnings] = withWarnings(() =>
      createTrapTool({ storage: s, fallback: 'hand' }).tool(),
    );
    assert.deepEqual([tool, warnings.length], [H, 1], raw);
  }
});

test('the Slingshot holds no Trap: a grab under it is refused and sends nothing', () => {
  const posted = attachClient();
  const { hand } = handDeps();
  const tt = createTrapTool({ storage: memoryStorage(), fallback: 'slingshot', hand });
  const [id, warnings] = withWarnings(() => tt.grabAtom(1, 5, { x: 0, y: 0 }));
  assert.deepEqual([id, warnings.length, posted, tt.trapOf(1)], [null, 1, [], null]);
  tt.selectTool('hand');
  assert.equal(tt.grabAtom(1, 5, { x: 1, y: 2 }), 0);
  const c = dampingFor(H.k, 1, 1.008);
  assert.deepEqual(posted, [
    { type: 'trap', trapId: 0, id: 5, k: H.k, cap: H.cap, x: 1, y: 2, c, vx: 0, vy: 0 },
  ]);
});

test('Force_Hand: c for the trapped mass, the pointer velocity on moves, zero once it stops', () => {
  const posted = attachClient();
  const { clock, hand, settle } = handDeps();
  const tt = createTrapTool({ storage: memoryStorage(), fallback: 'hand', hand });
  const at = (x, y) => ({ x, y });
  const msg = (x, y, c, vx, vy) => ({
    type: 'trap',
    trapId: 0,
    id: 6,
    k: H.k,
    cap: H.cap,
    x,
    y,
    c,
    vx,
    vy,
  });
  const cO = 2 * Math.sqrt(H.k * 15.999); // critical for an O atom
  assert.equal(tt.grabAtom(1, 6, at(100, 0)), 0);
  clock.t = 20;
  assert.equal(tt.moveTrap(1, at(118, 0)), true); // 18 pm in 20 ms = 900 pm/s = 10 pm/fs at 1×
  clock.t = 40;
  tt.moveTrap(1, at(118, 36)); // the 50 ms window: (18, 36) pm in 40 ms
  assert.equal(clock.timers.size, 1, 'one pending settle per pointer');
  settle(); // the pointer stopped: same target, zero velocity
  const v = (d, ms) => d / (ms / 1000) / 90;
  const expect = [
    msg(100, 0, cO, 0, 0),
    msg(118, 0, cO, 10, 0),
    msg(118, 36, cO, v(18, 40), v(36, 40)),
  ];
  assert.equal(posted.length, 4);
  posted.slice(0, 3).forEach((m, i) => {
    for (const key of ['vx', 'vy'])
      assert.ok(Math.abs(m[key] - expect[i][key]) < 1e-9, `${i} ${key}`);
    assert.deepEqual({ ...m, vx: 0, vy: 0 }, { ...expect[i], vx: 0, vy: 0 });
  });
  assert.deepEqual(posted[3], msg(118, 36, cO, 0, 0));
  // A molecule grab damps its centre of mass with c for the total mass; release cancels the settle.
  assert.equal(tt.grabMolecule(2, [5, 6, 7], at(0, 0)), 1);
  assert.equal(posted.at(-1).c, dampingFor(H.k, 1, 1.008 + 15.999 + 1.008));
  tt.moveTrap(2, at(5, 5));
  tt.releaseTrap(2);
  assert.equal(clock.timers.size, 0);
  // A Tool without damping sends no damping fields.
  tt.selectTool('afm');
  tt.grabAtom(3, 5, at(0, 0));
  assert.ok(!('c' in posted.at(-1)) && !('vx' in posted.at(-1)));
});

test('atom grab, move, release: exact trap Commands on one trap id', () => {
  const posted = attachClient();
  const tt = createTrapTool({ storage: memoryStorage() });
  assert.equal(tt.grabAtom(1, 42, { x: 100, y: -200 }), 0);
  assert.equal(tt.moveTrap(1, { x: 130, y: -180 }), true);
  tt.selectTool('afm'); // applies to the next grab, not the held Trap
  assert.equal(tt.moveTrap(1, { x: 160, y: -150 }), true);
  assert.equal(tt.releaseTrap(1), true);
  assert.deepEqual(posted, [
    { type: 'trap', trapId: 0, id: 42, k: T.k, cap: T.cap, x: 100, y: -200 },
    { type: 'trap', trapId: 0, id: 42, k: T.k, cap: T.cap, x: 130, y: -180 },
    { type: 'trap', trapId: 0, id: 42, k: T.k, cap: T.cap, x: 160, y: -150 },
    { type: 'trap', trapId: 0, id: -1 },
  ]);
  assert.equal(tt.trapOf(1), null);
  assert.equal(tt.moveTrap(1, { x: 0, y: 0 }), false);
  assert.equal(tt.releaseTrap(1), false);
  assert.equal(posted.length, 4);
});

test('molecule grab: a group trap with the molecule ids and the AFM spring', () => {
  const posted = attachClient();
  const tt = createTrapTool({ storage: memoryStorage() });
  tt.selectTool('afm');
  const ids = new Set([3, 4, 5]);
  assert.equal(tt.grabMolecule(7, ids, { x: 300, y: 900 }), 0);
  ids.add(6); // the held Trap keeps the ids of its grab
  tt.moveTrap(7, { x: 320, y: 880 });
  tt.releaseTrap(7);
  assert.deepEqual(posted, [
    { type: 'trap', trapId: 0, ids: [3, 4, 5], k: A.k, cap: A.cap, x: 300, y: 900 },
    { type: 'trap', trapId: 0, ids: [3, 4, 5], k: A.k, cap: A.cap, x: 320, y: 880 },
    { type: 'trap', trapId: 0, id: -1 },
  ]);
});

test('grabSelection: molecule → group trap, atom → single trap, empty → nothing', () => {
  const posted = attachClient();
  const tt = createTrapTool({ storage: memoryStorage() });
  const at = { x: 10, y: 20 };
  assert.equal(tt.grabSelection(1, { moleculeIds: new Set([8, 9]), atomId: 9 }, at), 0);
  assert.equal(tt.grabSelection(2, { moleculeIds: new Set(), atomId: 9 }, at), 1);
  assert.equal(tt.grabSelection(3, { moleculeIds: new Set(), atomId: null }, at), null);
  assert.equal(tt.grabSelection(4, null, at), null);
  assert.deepEqual(posted, [
    { type: 'trap', trapId: 0, ids: [8, 9], k: T.k, cap: T.cap, x: 10, y: 20 },
    { type: 'trap', trapId: 1, id: 9, k: T.k, cap: T.cap, x: 10, y: 20 },
  ]);
});

test('trap ids: lowest free per pointer, reused on release, exhaustion refused', () => {
  const posted = attachClient();
  const tt = createTrapTool({ storage: memoryStorage() });
  const at = { x: 0, y: 0 };
  for (let p = 0; p < MAX_TRAPS; p++) assert.equal(tt.grabAtom(100 + p, p, at), p);
  assert.equal(tt.grabAtom(100, 50, at), 0, 'a held pointer re-targets its own id');
  const [refused, warnings] = withWarnings(() => tt.grabAtom(999, 99, at));
  assert.equal(refused, null);
  assert.equal(warnings.length, 1);
  assert.equal(posted.length, MAX_TRAPS + 1, 'the refused grab sends nothing');
  assert.equal(tt.trapOf(999), null);
  assert.equal(tt.moveTrap(115, { x: 5, y: 5 }), true, 'held Traps are kept');
  assert.equal(tt.releaseTrap(103), true);
  assert.equal(tt.grabAtom(999, 99, at), 3);
  assert.deepEqual(
    posted.slice(-3).map((m) => [m.trapId, m.id]),
    [
      [15, 15],
      [3, -1],
      [3, 99],
    ],
  );
});

test('before the worker starts a grab sends nothing and holds no trap id', () => {
  const tt = createTrapTool({ storage: memoryStorage() });
  assert.equal(tt.grabAtom(1, 5, { x: 0, y: 0 }), null);
  assert.equal(tt.trapOf(1), null);
  const posted = attachClient();
  assert.equal(tt.grabAtom(2, 5, { x: 0, y: 0 }), 0);
  assert.equal(posted.length, 1);
  assert.throws(() => tt.grabAtom(3, -1, { x: 0, y: 0 }), RangeError);
  assert.equal(tt.trapOf(3), null);
});
