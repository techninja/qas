/**
 * Slingshot: the Kick_Energy in kJ/mol, the aim pause and its exact restore
 * on release (impulse first) and cancel, the `impulse` command of an atom
 * and a molecule, and the Speed_Cap. The bridge is a real simClient over a
 * port that records every posted message; the view is a recorded screen layout.
 * **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.10, 11.2, 11.3**
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { wasmSetPaused } from '#sim/wasmBridge.js';
import { setLastView } from '#sim/renderPick.js';
import { launchSpeed } from '#pages/sandbox/sandboxFieldUnits.js';
import { kickEnergyKjMol } from '#pages/sandbox/sandboxFieldAimEnergy.js';
import {
  aimBegin,
  aimCancel,
  aimRelease,
  aimUpdate,
  isAiming,
} from '#pages/sandbox/sandboxFieldAim.js';

const R = 120; // aim circle radius without a canvas
const N_A = 6.02214076e23;
// A lone H (id 1) at (100, 100) px and a water molecule (ids 2–4) around (400, 300) px.
const ATOMS = [
  { id: 1, symbol: 'H', mass: 1.008, sx: 100, sy: 100 },
  { id: 2, symbol: 'O', mass: 15.999, sx: 400, sy: 300 },
  { id: 3, symbol: 'H', mass: 1.008, sx: 390, sy: 310 },
  { id: 4, symbol: 'H', mass: 1.008, sx: 410, sy: 310 },
];
const BONDS = [
  { a: 2, b: 3, De: 459 },
  { a: 2, b: 4, De: 459 },
];
const WATER = { moleculeIds: new Set([2, 3, 4]), atomId: 2 };
const WATER_M = 15.999 + 2 * 1.008;

/** @type {any[]} */
let posted;
const of = (type) => posted.filter((m) => m.type === type);

beforeEach(() => {
  posted = [];
  const port = { post: ({ seq, ...m }) => posted.push(structuredClone(m)), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  posted.length = 0;
  bridge.sentPaused = false; // running, and the worker was told so
  Object.assign(SimState, {
    atoms: ATOMS,
    bonds: BONDS,
    paused: false,
    simSpeed: 4,
    timeScale: 1,
    launchMaxSpeedPmFs: 62,
    aimState: null,
  });
  const byId = new Map(ATOMS.map((a) => [a.id, { mass: a.mass, _sx: a.sx, _sy: a.sy }]));
  setLastView({ atoms: [...byId.values()], byId });
});

afterEach(() => {
  aimCancel();
  bridge.client = null;
  setLastView(null);
});

test('Kick_Energy: ½·m·v² in kJ/mol, equal to the SI calculation, summed over a molecule', () => {
  // ¹H at 10 pm/fs = 10⁴ m/s: ½ · (1.008e-3 kg/mol / N_A) · (10⁴ m/s)² · N_A / 1000 = 50.4 kJ/mol.
  const si = (0.5 * (1.008e-3 / N_A) * 1e4 ** 2 * N_A) / 1000;
  assert.ok(Math.abs(kickEnergyKjMol(1.008, 10) - si) < 1e-9);
  assert.ok(Math.abs(kickEnergyKjMol(1.008, 10) - 50.4) < 1e-9);
  assert.ok(Math.abs(kickEnergyKjMol([15.999, 1.008, 1.008], 5) - 0.5 * WATER_M * 25) < 1e-9);
  assert.equal(kickEnergyKjMol([1, NaN, -3], 2), 2);
  // Live readout: a full draw on the molecule shows Σ½mᵢ·cap² and the target's references.
  aimBegin(WATER, { x: 400, y: 302 });
  aimUpdate({ x: 400 + 2 * R, y: 302 });
  const a = SimState.aimState;
  assert.equal(a.frac, 1);
  assert.ok(Math.abs(a.kickKjMol - 0.5 * WATER_M * 62 ** 2) < 1e-6);
  assert.equal(a.maxKjMol, a.kickKjMol);
  assert.deepEqual(a.refs.bonds, [{ label: 'O–H', kj: 459 }]);
});

test('aim pause: aim pauses the sim; release sends the impulse, then restores speed and run state', () => {
  SimState.timeScale = 0.7;
  assert.ok(aimBegin(1, { x: 100, y: 100 }));
  assert.ok(isAiming());
  assert.deepEqual(posted, [{ type: 'pause', on: true }]);
  assert.equal(SimState.paused, true);
  aimBegin(1, { x: 100, y: 100 }); // re-target: still paused, run state kept
  assert.equal(posted.length, 1);
  aimUpdate({ x: 100 + R, y: 100 });
  aimRelease();
  assert.deepEqual(
    posted.map((m) => m.type),
    ['pause', 'impulse', 'speed', 'pause'],
    'the impulse is sent before the run state is restored (Req 8.10)',
  );
  assert.deepEqual(posted.slice(-2), [
    { type: 'speed', value: 4 },
    { type: 'pause', on: false },
  ]);
  assert.deepEqual([SimState.paused, SimState.timeScale, isAiming()], [false, 0.7, false]);

  SimState.simSpeed = Infinity; // Sim speed "max"
  wasmSetPaused(true); // the user had paused: the sim stays paused after the aim
  posted.length = 0;
  aimBegin(WATER, { x: 400, y: 302 });
  aimUpdate({ x: 400 + R, y: 302 });
  assert.equal(aimCancel(), true);
  assert.deepEqual(posted, [{ type: 'speed', value: null }]);
  assert.equal(SimState.paused, true);
  assert.equal(of('impulse').length, 0, 'cancel fires nothing');
  assert.equal(SimState.aimState, null);
  wasmSetPaused(false);

  posted.length = 0;
  assert.equal(aimCancel(), false);
  assert.equal(aimRelease(), null);
  assert.equal(aimBegin([], { x: 0, y: 0 }), false);
  assert.deepEqual(posted, [], 'nothing is sent without an aim');
});

test('impulse: an atom gets { id }, a molecule one { ids } command with the same Δv per atom', () => {
  aimBegin(1, { x: 100, y: 100 });
  aimUpdate({ x: 100 + R / 2, y: 100 }); // pull right by half the circle → fire left
  const kick = aimRelease();
  const v = launchSpeed(0.5, 62);
  assert.deepEqual(of('impulse'), [{ type: 'impulse', id: 1, dvx: -v, dvy: kick.dvy }]);
  assert.ok(Math.abs(kick.dvy) < 1e-12);

  posted.length = 0;
  aimBegin(WATER, { x: 400, y: 302 });
  aimUpdate({ x: 400, y: 302 + R }); // pull down to the edge → fire up at the Speed_Cap
  aimRelease();
  const [m] = of('impulse');
  assert.deepEqual(m.ids, [2, 3, 4]);
  assert.equal(m.id, undefined);
  assert.ok(Math.abs(Math.hypot(m.dvx, m.dvy) - 62) < 1e-9 && m.dvy < 0);

  posted.length = 0;
  aimBegin(WATER, { x: 400, y: 302 }); // long press released in place
  aimUpdate({ x: 403, y: 304 });
  assert.equal(aimRelease(), null);
  assert.equal(of('impulse').length, 0);
});

test('Speed_Cap: no pull, however far, injects more than the cap', () => {
  for (const cap of [62, 5, 0.3]) {
    SimState.launchMaxSpeedPmFs = cap;
    for (let k = 0; k < 16; k++) {
      const ang = (k * Math.PI) / 8;
      for (const dist of [R * 0.3, R, 5 * R, 1e6]) {
        aimBegin(1, { x: 100, y: 100 });
        aimUpdate({ x: 100 + dist * Math.cos(ang), y: 100 + dist * Math.sin(ang) });
        const kick = aimRelease();
        const speed = Math.hypot(kick.dvx, kick.dvy);
        assert.ok(speed <= cap, `cap ${cap} angle ${k} dist ${dist}: ${speed}`);
        if (dist >= R) assert.ok(cap - speed < 1e-9 * cap, `full draw reaches the cap: ${speed}`);
      }
    }
  }
});
