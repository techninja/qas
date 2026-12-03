/**
 * Splat templates (canvas-first-ui task 15.1, Req 21.1, 21.4): deterministic
 * per key, weights add up to the electrons, the lobes sit on the frame axes
 * by Hund's rule, and the bond density follows the LCAO overlap.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A0_PM } from '#sim/splat/slaterRules.js';
import { apportion, atomTemplate } from '#sim/splat/splatTemplates.js';
import { bondTemplate, overlap1s, valenceZeta } from '#sim/splat/splatBondTemplate.js';
import { createRegistry } from '#sim/splat/splatRegistry.js';

/** Mean of f over the template's points. @param {Float32Array} p @param {(x: number, y: number, z: number) => number} f */
const avg = (p, f) => {
  let s = 0;
  for (let i = 0; i < p.length; i += 4) s += f(p[i], p[i + 1], p[i + 2]);
  return s / (p.length / 4);
};
const weights = (/** @type {Float32Array} */ p) =>
  p.filter((_, i) => i % 4 === 3).reduce((t, w) => t + w, 0);

test('templates are deterministic per key and differ between keys', () => {
  const a = atomTemplate(8, 0, true, 128),
    b = atomTemplate(8, 0, true, 128);
  assert.deepEqual(a.points, b.points);
  assert.notDeepEqual(a.points, atomTemplate(8, 0, false, 128).points);
  assert.notDeepEqual(a.points, atomTemplate(8, -1, true, 128).points);
  assert.equal(a.points.length, 4 * 128);
});

test('weights add up to the electrons; H⁺ draws nothing', () => {
  for (const [Z, q, e] of [
    [1, 0, 1],
    [8, 0, 6],
    [8, -1, 7],
    [11, 1, 8],
    [26, 0, 8],
  ]) {
    const t = atomTemplate(Z, q, true, 200);
    assert.equal(t.electrons, e, `Z ${Z} q ${q}`);
    assert.ok(Math.abs(weights(t.points) - e) < 1e-4);
  }
  assert.equal(atomTemplate(1, 1, true).electrons, 0);
  assert.deepEqual(apportion([2, 1, 1, 2], 7), [3, 1, 1, 2], 'remainder to the first largest');
});

test('H 1s template: ⟨r⟩ ≈ 1.5 a₀, spherical', () => {
  const t = atomTemplate(1, 0, true, 8192);
  const r = avg(t.points, (x, y, z) => Math.hypot(x, y, z)) / A0_PM;
  assert.ok(Math.abs(r - 1.5) < 0.03, `⟨r⟩ = ${r} a₀`);
  assert.ok(Math.abs(t.meanR / A0_PM - 1.5) < 1e-9);
  const [x2, z2] = [avg(t.points, (x) => x * x), avg(t.points, (x, y, z) => z * z)];
  assert.ok(Math.abs(x2 / z2 - 1) < 0.08, `x²/z² = ${x2 / z2}`);
});

test("lobes by Hund's rule: F (2p⁵) is thin along its bond axis z, O (2p⁴) wide along y", () => {
  const m2 = (/** @type {Float32Array} */ p) => [0, 1, 2].map((c) => avg(p, (...v) => v[c] ** 2));
  const [fx, fy, fz] = m2(atomTemplate(9, 0, true, 4096).points);
  // Electron-weighted second moments in units of ⟨r²⟩: F z²/x² = 2.07/2.47, O y²/x² = 2.27/1.87.
  assert.ok(fz < 0.92 * fx && fz < 0.92 * fy, `F x² ${fx} y² ${fy} z² ${fz}`);
  const [ox, oy, oz] = m2(atomTemplate(8, 0, true, 4096).points);
  assert.ok(oy > 1.1 * ox && oy > 1.1 * oz, `O x² ${ox} y² ${oy} z² ${oz}`);
  const [sx, sy, sz] = m2(atomTemplate(9, 0, false, 4096).points);
  assert.ok(Math.max(sx, sy, sz) < 1.12 * Math.min(sx, sy, sz), 'unbonded: spherical average');
});

test('bond density: H₂ overlap 0.753 at 1.4 a₀, shared density leans to the compact atom', () => {
  assert.ok(Math.abs(overlap1s(1.4) - 0.7529) < 1e-3, 'S(H₂, ζ = 1, R = 1.4 a₀)');
  const hh = bondTemplate(1, 1, 1.4 * A0_PM, 4096);
  assert.ok(Math.abs((hh.share ?? 0) - 0.7529 / 1.7529) < 1e-3);
  assert.ok(Math.abs(weights(hh.points) - 2 * (hh.share ?? 0)) < 1e-3);
  assert.ok(Math.abs(avg(hh.points, (x, y, z) => z)) < 2, 'H–H centred');
  assert.ok(valenceZeta(8) > valenceZeta(1));
  const ho = bondTemplate(1, 8, 96, 4096); // z from H to O
  assert.ok(avg(ho.points, (x, y, z) => z) > 2, 'H–O density leans toward O');
});

test('the registry gives each template one slot and reports new ones once', () => {
  const reg = createRegistry(64, 3);
  const a = reg.atom(8, 0, true);
  assert.equal(reg.atom(8, 0, true), a);
  const b = reg.bond(1, 8, 96);
  assert.deepEqual([a?.slot, b?.slot], [0, 1]);
  assert.deepEqual(
    reg.takeDirty().map((t) => t.slot),
    [0, 1],
  );
  assert.deepEqual(reg.takeDirty(), []);
  reg.atom(1, 0, false);
  const warn = console.warn;
  console.warn = () => {};
  assert.equal(reg.atom(17, 0, true), null, 'past capacity');
  console.warn = warn;
});
