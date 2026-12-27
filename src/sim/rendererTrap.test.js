/**
 * Trap visualization, pure parts (canvas-first-ui task 19.7; design §13, §20,
 * "Tether model"): the Tether and force-field hint styles (colour by Tool
 * only, width, glow, hint radius and opacity non-decreasing in |F| / cap and
 * at their maximum at the Force_Cap, the Force_Hand's distinct style), the
 * readout (pN below 1 nN, nN at or above, ΔW in kJ/mol), the anchor (the
 * atom, or the mass-weighted centre of mass by minimum image, at most 64
 * members), and the kernel's damped capped force.
 * **Validates: Requirements 24.1, 24.2, 24.3, 24.4, 24.5, 24.6, 24.10, 24.11**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS } from '#sim/trapToolRegistry.js';
import {
  MAX_TRAP_MEMBERS,
  PN_PER_KJ_MOL_PM,
  TOOL_COLOURS,
  fieldHintStyle,
  formatTrapReadout,
  tetherStyle,
  trapAnchor,
  trapForce,
} from '#sim/rendererTrap.js';

const GRAB = ['tweezer', 'afm', 'hand'];
const FRACS = Array.from({ length: 21 }, (_, i) => i / 20);
const close = (a, b, msg, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≉ ${b}`);
/** Non-decreasing over FRACS, maximal at 1, and the same beyond 1. */
function growsToCap(styleAt, key, id) {
  const v = FRACS.map((f) => styleAt(f, id)[key]);
  v.slice(1).forEach((x, i) => assert.ok(x >= v[i], `${id} ${key} drops at f = ${FRACS[i + 1]}`));
  assert.equal(Math.max(...v), v.at(-1), `${id} ${key} is largest at the cap`);
  assert.equal(styleAt(3, id)[key], v.at(-1), `${id} ${key} past the cap`);
  assert.equal(styleAt(NaN, id)[key], v[0], `${id} ${key} at NaN`);
}

test('tetherStyle: colour by Tool only; width and glow grow to the cap; the hand is distinct', () => {
  assert.deepEqual(
    [tetherStyle(0.5, 'tweezer').colour, tetherStyle(0.5, 'afm').colour],
    ['#22d3ee', '#f59e0b'],
  );
  for (const id of GRAB) {
    assert.equal(new Set(FRACS.map((f) => tetherStyle(f, id).colour)).size, 1, `${id} colour`);
    for (const key of ['width', 'glow', 'coreWidth']) growsToCap(tetherStyle, key, id);
  }
  assert.equal(new Set(GRAB.map((id) => TOOL_COLOURS[id])).size, 3, 'one colour per grab Tool');
  for (const id of ['tweezer', 'afm']) {
    for (const f of [0, 0.25, 1]) {
      const s = tetherStyle(f, id);
      close(s.width, 1.5 + 4.5 * f, `${id} width`);
      close(s.glow, 12 * f, `${id} glow`);
      assert.deepEqual([s.dash, s.core, s.flow], [[], null, 0], `${id} solid, still`);
    }
  }
  // "Impossible force" (Req 24.11): bolder, always glowing, dashed and marching, a bright core.
  const [hand, afm] = [tetherStyle(0, 'hand'), tetherStyle(0, 'afm')];
  assert.ok(hand.width > afm.width && hand.glow > 0 && hand.dash.length > 0 && hand.flow > 0);
  assert.ok(typeof hand.core === 'string' && hand.coreWidth > 0);
  assert.ok(tetherStyle(1, 'hand').width > tetherStyle(1, 'afm').width);
});

test('fieldHintStyle: radius, opacity, and stroke grow to the cap; colour by Tool; hand field lines', () => {
  for (const id of [...GRAB, 'slingshot']) {
    for (const key of ['radius', 'alpha', 'width']) growsToCap(fieldHintStyle, key, id);
    const s = fieldHintStyle(0, id);
    assert.equal(s.colour, TOOL_COLOURS[id]);
    assert.equal(fieldHintStyle(1, id).colour, s.colour);
    assert.ok(s.radius >= 10 && s.alpha >= 0.25, `${id} visible at f = 0 (an active, idle trap)`);
    assert.ok(fieldHintStyle(1, id).alpha <= 1 && s.period > 0 && s.count >= 1);
  }
  const kinds = GRAB.map((id) => fieldHintStyle(0.5, id).kind);
  assert.deepEqual(kinds, ['rings', 'ring', 'lines']);
  assert.equal(fieldHintStyle(0.5, 'bogus').kind, 'rings');
});

test('formatTrapReadout: pN below 1 nN, nN (2 s.f.) at or above, ΔW with one decimal', () => {
  const force = (F) => formatTrapReadout(F, 0).force;
  assert.equal(force(TOOLS.tweezer.cap), '50 pN', 'the tweezer cap, 49.8 pN');
  assert.equal(force(TOOLS.afm.cap), '2.5 nN', 'the AFM cap, 2.49 nN');
  assert.equal(force(TOOLS.hand.cap), '50 nN', 'the Force_Hand cap, 49.8 nN');
  assert.equal(force((1000 + 1e-9) / PN_PER_KJ_MOL_PM), '1.0 nN', 'at 1 nN');
  assert.equal(force(999 / PN_PER_KJ_MOL_PM), '999 pN');
  assert.equal(force(-0.001), '1.7 pN', 'a magnitude, one decimal below 10 pN');
  assert.equal(force(0), '0.0 pN');
  assert.equal(force(150), '250 nN', 'no exponent notation');
  assert.equal(force(NaN), '—');
  const work = (dW) => formatTrapReadout(0, dW).work;
  assert.deepEqual([3.5 - 1.2, -3.26, -0.04, 0, 1234.56, NaN].map(work), [
    'ΔW +2.3 kJ/mol',
    'ΔW -3.3 kJ/mol',
    'ΔW 0.0 kJ/mol',
    'ΔW 0.0 kJ/mol',
    'ΔW +1234.6 kJ/mol',
    'ΔW — kJ/mol',
  ]);
});

test('trapAnchor: the atom, or the mass-weighted centre of mass by minimum image', () => {
  const box = [2000, 1200, 600];
  const byId = new Map([
    [1, { x: 10, y: 600, z: 50, vx: 2, vy: -1, mass: 15.999 }],
    [2, { x: 1990, y: 600, z: 30, vx: -4, vy: 3, mass: 1.008 }], // across the x boundary
    [3, { x: 20, y: 640, z: 40, vx: 0, vy: 0, mass: 0.5 }], // counted as 1 u
  ]);
  assert.deepEqual(trapAnchor([1], byId, box), { x: 10, y: 600, z: 50, vx: 2, vy: -1, n: 1 });
  const a = /** @type {any} */ (trapAnchor([1, 2, 3, 99], byId, box));
  const M = 15.999 + 1.008 + 1;
  close(a.x, 10 + (1.008 * -20 + 1 * 10) / M, 'x through the boundary');
  close(a.y, 600 + 40 / M, 'y');
  close(a.z, 50 + (1.008 * -20 + 1 * -10) / M, 'z');
  close(a.vx, (15.999 * 2 - 1.008 * 4) / M, 'vx');
  close(a.vy, (-15.999 + 1.008 * 3) / M, 'vy');
  assert.equal(a.n, 3, 'the missing id 99 is skipped');
  assert.equal(trapAnchor([98, 99], byId, box), null);
  // The kernel keeps the first MAX_TRAP_MEMBERS members it finds.
  const many = new Map(Array.from({ length: 70 }, (_, i) => [i, { x: i < 64 ? 500 : 1500, y: 0 }]));
  const ids = [-1, ...many.keys()];
  assert.deepEqual(
    [trapAnchor(ids, many, box)?.x, trapAnchor(ids, many, box)?.n],
    [500, MAX_TRAP_MEMBERS],
  );
});

test('trapForce: the kernel capped spring, damping toward the target velocity, minimum image', () => {
  const box = [2000, 1200, 0];
  const at = (x, y, vx = 0, vy = 0) => ({ x, y, z: 0, vx, vy, n: 1 });
  const T = { ...TOOLS.tweezer, target: { x: 100, y: 100 } };
  const f1 = trapForce(T, at(130, 100), box); // 30 pm: below cap / k = 75 pm
  close(f1.fx, -0.0004 * 30, 'fx');
  assert.ok(f1.fy === 0 && f1.dx === 30 && f1.dy === 0, 'along x');
  close(f1.frac, 0.4, 'frac');
  const f2 = trapForce(T, at(100 - 300, 100 + 400), box); // 500 pm: capped
  close(Math.hypot(f2.fx, f2.fy), T.cap, '|F| = cap');
  close(f2.fx / f2.fy, -300 / 400, 'direction kept', 1e-12);
  assert.deepEqual([f2.mag, f2.frac], [T.cap, 1]);
  const f3 = trapForce(T, at(1990, 100), box); // 1990 − 100 wraps to −110 pm
  assert.equal(f3.dx, -110);
  assert.ok(f3.fx > 0, 'pulled across the boundary');
  // The Force_Hand: −k·d − c·(v − v_target), still capped at 30.
  const H = { ...TOOLS.hand, c: 0.8, target: { x: 0, y: 0 }, vTarget: { vx: 10, vy: 0 } };
  const f4 = trapForce(H, at(5, 0, 2, 1), box);
  close(f4.fx, -0.16 * 5 - 0.8 * (2 - 10), 'damped fx');
  close(f4.fy, -0.8 * 1, 'damped fy');
  close(f4.frac, Math.hypot(f4.fx, f4.fy) / 30, 'frac');
  assert.equal(trapForce({ ...H, c: 0 }, at(5, 0, 2, 1), box).fx, -0.16 * 5, 'c = 0: no damping');
  assert.equal(trapForce({ ...T, cap: 0 }, at(500, 0), box).frac, 0, 'cap 0');
});
