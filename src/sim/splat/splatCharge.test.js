/**
 * Partial charge → cloud size and colour (canvas-first-ui task 15.1,
 * Req 21.3): the charge states and their weights, a cloud that never shrinks
 * as the atom gets more negative, a colour that moves monotonically from
 * electron-rich blue to electron-poor red, and the bond covalency.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPLAT_ELEMENTS } from '#sim/splat/splatElements.js';
import {
  PHASE_MINUS,
  PHASE_PLUS,
  PHASE_TINT_MAX,
  POOR,
  RICH,
  chargeStates,
  cloudColour,
  cloudElectrons,
  cloudRadius,
  covalency,
  phaseColour,
} from '#sim/splat/splatCharge.js';

const GRID = Array.from({ length: 61 }, (_, i) => -1.5 + i * 0.05);

test('charge states split q between ⌊q⌋ and ⌊q⌋ + 1', () => {
  assert.deepEqual(chargeStates(0, 8), [{ q: 0, w: 1 }]);
  const s = chargeStates(-0.8, 8);
  assert.deepEqual(
    s.map((x) => x.q),
    [-1, 0],
  );
  assert.ok(Math.abs(s[0].w - 0.8) < 1e-12 && Math.abs(s[1].w - 0.2) < 1e-12);
  assert.deepEqual(chargeStates(1.4, 1), [{ q: 1, w: 1 }], 'H is at most H⁺');
  assert.deepEqual(chargeStates(NaN, 8), [{ q: 0, w: 1 }]);
  assert.deepEqual(chargeStates(-1.5, 1), [{ q: -1, w: 1 }], 'H⁻ is the most negative H');
  assert.deepEqual(chargeStates(-0.5, 18), [{ q: 0, w: 1 }], 'no Ar⁻');
  assert.deepEqual(chargeStates(-1.5, 8), [
    { q: -2, w: 0.5 },
    { q: -1, w: 0.5 },
  ]);
  for (const q of GRID) {
    const w = chargeStates(q, 17).reduce((t, x) => t + x.w, 0);
    assert.ok(Math.abs(w - 1) < 1e-12, `weights at ${q}`);
  }
  // O at −0.8: 0.8 × 7 + 0.2 × 6 electrons.
  assert.ok(Math.abs(cloudElectrons(8, -0.8) - 6.8) < 1e-12);
});

test('more negative → larger cloud, for every kernel element', () => {
  for (const el of SPLAT_ELEMENTS) {
    let prev = Infinity;
    for (const q of GRID) {
      const r = cloudRadius(el.Z, q);
      assert.ok(r <= prev + 1e-9, `${el.symbol}: r(${q.toFixed(2)}) = ${r} > ${prev}`);
      prev = r;
    }
  }
  for (const Z of [8, 11, 17]) {
    assert.ok(
      cloudRadius(Z, -1) > cloudRadius(Z, 0) && cloudRadius(Z, 0) > cloudRadius(Z, 1),
      `Z ${Z}`,
    );
  }
  // Na⁺ draws its compact 2s² 2p⁶ shell: far smaller than the neutral 3s.
  assert.ok(cloudRadius(11, 1) < 0.25 * cloudRadius(11, 0));
});

test('colour: element colour at q = 0, monotonic from blue (−) to red (+)', () => {
  const warmth = (/** @type {number[]} */ c) => c[0] - c[2];
  for (const el of SPLAT_ELEMENTS) {
    assert.deepEqual(cloudColour(el.rgb, 0), el.rgb, el.symbol);
    let prev = -Infinity;
    for (const q of GRID) {
      const w = warmth(cloudColour(el.rgb, q));
      assert.ok(w >= prev - 1e-9, `${el.symbol}: warmth(${q.toFixed(2)}) = ${w} < ${prev}`);
      prev = w;
    }
    // The targets are the warmth extremes (−255, +255), so every element shifts strictly.
    const [w0, w1] = [warmth(cloudColour(el.rgb, -1)), warmth(cloudColour(el.rgb, 1))];
    assert.ok(w0 < warmth(el.rgb) && warmth(el.rgb) < w1, el.symbol);
  }
  assert.deepEqual([warmth([...RICH]), warmth([...POOR])], [-255, 255]);
});

test('phase colours (Orbitals_Mode): orange +, sky blue −, a charge tint that keeps them apart', () => {
  assert.deepEqual([phaseColour(1, 0), phaseColour(-1, 0)], [[...PHASE_PLUS], [...PHASE_MINUS]]);
  assert.ok(PHASE_TINT_MAX <= 0.25, 'a subtle tint');
  for (const q of [...GRID, -2, 2, NaN]) {
    const [p, m] = [phaseColour(1, q), phaseColour(-1, q)];
    assert.ok(p[0] > p[2] + 60, `+ stays warm at ${q}: ${p}`);
    assert.ok(m[2] > m[0] + 40, `− stays cool at ${q}: ${m}`);
    assert.ok(Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) > 150, `apart at ${q}`);
  }
  const warmth = (/** @type {number[]} */ c) => c[0] - c[2];
  assert.ok(warmth(phaseColour(1, -1)) < warmth(PHASE_PLUS), 'electron-rich tints toward blue');
  assert.ok(warmth(phaseColour(-1, 1)) > warmth(PHASE_MINUS), 'electron-poor tints toward red');
});

test('covalency: 1 for equal charges, 0 for a full ion pair, symmetric', () => {
  assert.equal(covalency(0, 0), 1);
  assert.equal(covalency(1, -1), 0);
  assert.equal(covalency(-0.8, 0.4), covalency(0.4, -0.8));
  assert.ok(Math.abs(covalency(-0.8, 0.4) - 0.64) < 1e-12);
  assert.equal(covalency(NaN, 0), 1);
});
