/**
 * VSEPR lobe directions of Orbitals_Mode (canvas-first-ui task 21.3,
 * Req 30.16, 30.18): the σ lobes on the bond vectors, the lone pairs of
 * water in the plane through the bisector perpendicular to the bond plane at
 * Coulson's angle, NH₃'s lone pair on its axis, HF's three at 109.47°, the
 * sp² lone pairs at 120°, and the π axes perpendicular to the σ framework
 * with the same sign at both ends of a π bond, in any orientation.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '#sim/splat/orbitalSampling.js';
import { hybridization } from '#sim/splat/splatHybrid.js';
import { SIGN_REF, lobeDirections, lonePairAngle } from '#sim/splat/splatHybridFrame.js';

/** @param {number[]} a @param {number[]} b */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Angle between two vectors, degrees. @param {number[]} a @param {number[]} b */
const deg = (a, b) =>
  (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b)))) * 180) /
  Math.PI;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
/** Seeded random rotations (row-major) and the identity. */
const ROTATIONS = (() => {
  const r = rng(213);
  const out = [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
  for (let k = 0; k < 12; k++) {
    const [a, b, c] = [r() * 2 * Math.PI, Math.acos(2 * r() - 1), r() * 2 * Math.PI];
    const [ca, sa, cb, sb, cc, sc] = [a, a, b, b, c, c].map((t, i) =>
      (i % 2 ? Math.sin : Math.cos)(t),
    );
    out.push([ca * cc - sa * cb * sc, -ca * sc - sa * cb * cc, sa * sb, sa * cc + ca * cb * sc, -sa * sc + ca * cb * cc, -ca * sb, sb * sc, sb * cc, cb]); // prettier-ignore
  }
  return out;
})();
/** @param {number[]} R @param {number[]} v */
const turn = (R, v) =>
  [0, 1, 2].map((i) => R[3 * i] * v[0] + R[3 * i + 1] * v[1] + R[3 * i + 2] * v[2]);
const THETA = (104.5 * Math.PI) / 180;
const WATER = [[96, 0, 0], [96 * Math.cos(THETA), 96 * Math.sin(THETA), 0]]; // prettier-ignore
const H = (/** @type {number} */ Z, /** @type {number[]} */ o) =>
  /** @type {any} */ (hybridization(Z, o));

test("Coulson's lone-pair angle: 109.47° for tetrahedral bonds, 115.3° for water's 104.5°", () => {
  near((lonePairAngle(Math.acos(-1 / 3)) * 180) / Math.PI, 109.47, 0.01, 'tetrahedral');
  near((lonePairAngle(THETA) * 180) / Math.PI, 115.3, 0.1, 'water');
});

test('H₂O: σ lobes on the O–H bonds, two lone pairs in the plane ⟂ the bond plane, any orientation', () => {
  for (const R of ROTATIONS) {
    const b = WATER.map((v) => turn(R, v));
    const d = lobeDirections(H(8, [1, 1]), b);
    d.sigma.forEach((s, i) => near(deg(s, b[i]), 0, 1e-4, 'σ lobe on its bond'));
    assert.equal(d.lone.length, 2);
    const inPlane = [b[0][0] - b[1][0], b[0][1] - b[1][1], b[0][2] - b[1][2]];
    const normal = turn(R, [0, 0, 1]);
    const bisector = [0, 1, 2].map((i) => b[0][i] + b[1][i]);
    for (const l of d.lone) {
      near(dot(l, inPlane), 0, 1e-9, 'in the plane through the bisector ⟂ the bond plane');
      assert.ok(dot(l, bisector) < 0, 'away from the H atoms');
      near(deg(l, b[0]), deg(l, b[1]), 1e-6, 'the same angle to both bonds');
    }
    near(dot(d.lone[0], normal), -dot(d.lone[1], normal), 1e-9, 'mirror images in the bond plane');
    assert.ok(Math.abs(dot(d.lone[0], normal)) > 0.8, 'out of the bond plane');
    near(deg(d.lone[0], d.lone[1]), 115.3, 0.1, "at Coulson's angle");
    assert.equal(d.pi.length, 0);
  }
});

test("NH₃'s lone pair on its axis; CH₄ all σ; HF's three lone pairs at 109.47°, 120° apart", () => {
  const nh3 = [[94, 0, -38], [-47, 81.4, -38], [-47, -81.4, -38]]; // prettier-ignore
  for (const R of ROTATIONS) {
    const b = nh3.map((v) => turn(R, v));
    const [lp] = lobeDirections(H(7, [1, 1, 1]), b).lone;
    near(deg(lp, turn(R, [0, 0, 1])), 0, 0.5, 'NH₃ lone pair on the C₃ axis, opposite the H');
    const hf = turn(R, [0, 92, 0]);
    const d = lobeDirections(H(9, [1]), [hf]);
    assert.equal(d.lone.length, 3);
    for (const l of d.lone) near(deg(l, hf), 109.47, 0.01, 'HF lone pair to the bond');
    near(deg(d.lone[0], d.lone[1]), deg(d.lone[1], d.lone[2]), 1e-6, 'HF lone pairs equivalent');
  }
  const ch4 = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]; // prettier-ignore
  const d = lobeDirections(H(6, [1, 1, 1, 1]), ch4);
  assert.deepEqual([d.sigma.length, d.lone.length, d.pi.length], [4, 0, 0]);
});

test('sp² O₂ and sp N₂: lone pairs at 120° (O) or opposite (N), π axes ⟂ and signed alike at both ends', () => {
  for (const R of ROTATIONS) {
    const axis = turn(R, [121, 0, 0]);
    const back = axis.map((v) => -v);
    const [a, b] = [lobeDirections(H(8, [2]), [axis]), lobeDirections(H(8, [2]), [back])];
    for (const l of a.lone) near(deg(l, axis), 120, 1e-6, 'O₂ lone pair to the bond');
    near(dot(a.pi[0], a.lone[0]), 0, 1e-9, 'π ⟂ the sp² plane');
    near(dot(a.pi[0], axis), 0, 1e-9, 'π ⟂ the bond');
    near(deg(a.pi[0], b.pi[0]), 0, 1e-4, 'both O π axes alike: an in-phase π');
    assert.ok(dot(a.pi[0], SIGN_REF) >= 0);
    const [n, m] = [lobeDirections(H(7, [3]), [axis]), lobeDirections(H(7, [3]), [back])];
    near(deg(n.lone[0], axis), 180, 1e-4, 'N₂ lone pair opposite the bond');
    assert.equal(n.pi.length, 2);
    near(dot(n.pi[0], n.pi[1]), 0, 1e-9, 'two π axes ⟂ each other');
    for (const p of n.pi) near(dot(p, axis), 0, 1e-9, 'π ⟂ the bond');
    n.pi.forEach((p, i) => near(deg(p, m.pi[i]), 0, 1e-4, 'both N π axes alike'));
  }
});

test('a terminal atom follows its partner: the O of formaldehyde keeps the molecular plane', () => {
  // H₂C=O in the xy plane: C at the origin, O on +x, the H at ±120°; the O's ref is a C–H bond.
  const toC = [-121, 0, 0];
  const ref = [-55, 95, 0];
  const d = lobeDirections(H(8, [2]), [toC], ref);
  for (const l of d.lone) near(l[2], 0, 1e-9, 'O lone pairs in the molecular plane');
  near(Math.abs(d.pi[0][2]), 1, 1e-9, 'O π axis ⟂ the molecular plane');
  const c = lobeDirections(H(6, [2, 1, 1]), [[121, 0, 0], [-55, 95, 0], [-55, -95, 0]]); // prettier-ignore
  near(deg(c.pi[0], d.pi[0]), 0, 1e-4, 'the C and O π axes alike');
});
