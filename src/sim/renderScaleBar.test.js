/**
 * Scale_Bar (canvas-first-ui task 28.2; design §28): the span is the longest
 * 1-2-5 length that fits the bar, its label is the bar's world length in pm,
 * Å or nm by the stated thresholds, it hides on a degenerate zoom, and it
 * sits bottom-left above the panel bars, right of the 3D Orientation_Gizmo.
 * **Validates: Requirements 35.4, 35.5, 35.8**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gizmoBox } from '#sim/rendererGizmo.js';
import { gridStep } from '#sim/renderGrid.js';
import * as B from '#sim/renderScaleBar.js';

const LADDER = new Set(Array.from({ length: 16 }, (_, n) => gridStep(n)));
const RANGE = { pm: [1, 100], Å: [1, 10], nm: [1, Infinity] };
const UNIT_PM = { pm: 1, Å: 100, nm: 1000 };

/** Parse "12.5 Å" → { value, unit }. */
const parse = (label) => {
  const [, value, unit] = /^([\d.]+) (pm|Å|nm)$/.exec(label) ?? [];
  return { value: Number(value), unit };
};

test('the label states the world length of the bar in the right unit, at every zoom', () => {
  for (let i = 0; i <= 3000; i++) {
    const wpp = 0.02 * 20000 ** (i / 3000); // 0.02 … 400 pm per px
    const span = B.scaleBarSpan(wpp, 120);
    assert.ok(LADDER.has(span.pm), `${span.pm} pm is a 1-2-5 length`);
    assert.ok(Math.abs(span.px * wpp - span.pm) <= 1e-9 * span.pm, 'px × pm/px = pm');
    assert.ok(span.px <= 120 + 1e-9 && span.px > 120 / 2.5 - 1e-9, `${span.px} px long`);
    const { value, unit } = parse(B.scaleBarLabel(span.pm));
    assert.ok(Math.abs(value * UNIT_PM[unit] - span.pm) <= 1e-9 * span.pm, `${value} ${unit}`);
    const [lo, hi] = RANGE[unit];
    assert.ok(
      value >= lo && (unit === 'Å' ? value <= hi : value < hi),
      `${value} in ${unit} range`,
    );
  }
});

test('unit thresholds: pm below 100 pm, Å from 100 to 1000 pm, nm above', () => {
  const cases = [
    [1, '1 pm'],
    [50, '50 pm'],
    [99, '99 pm'],
    [100, '1 Å'],
    [150, '1.5 Å'],
    [500, '5 Å'],
    [1000, '10 Å'],
    [2000, '2 nm'],
    [20000, '20 nm'],
  ];
  for (const [pm, label] of cases) assert.equal(B.scaleBarLabel(pm), label);
  assert.deepEqual(B.UNIT_AT, { angstrom: 100, nm: 1000 });
});

test('the span follows the zoom and hides when no length fits', () => {
  assert.deepEqual(B.scaleBarSpan(1, 120), { pm: 100, px: 100 });
  assert.deepEqual(B.scaleBarSpan(0.5, 120), { pm: 50, px: 100 });
  assert.deepEqual(B.scaleBarSpan(2.5, 120), { pm: 200, px: 80 });
  for (const wpp of [NaN, 0, -2, Infinity]) assert.equal(B.scaleBarSpan(wpp, 120), null);
  assert.equal(B.scaleBarSpan(0.001, 120), null, 'not even 1 pm fits: hidden');
  assert.equal(B.scaleBarSpan(1e9, 120).pm, 1e5, 'clamped to 100 nm');
});

test('placement: bottom-left above the panel bars in 2D, right of the gizmo in 3D', () => {
  const [w, h] = [1280, 700];
  const flat = B.scaleBarLayout(false, w, h, 40, 90);
  assert.equal(flat.x, B.SCALE_BAR.left);
  assert.equal(flat.y + flat.h, h - B.SCALE_BAR.bottom);
  assert.equal(flat.x1 - flat.x0, 90, 'the bar is drawn the span length');
  assert.ok(flat.w >= 90 + 2 * B.SCALE_BAR.pad);
  const deep = B.scaleBarLayout(true, w, h, 40, 90);
  const g = gizmoBox(w, h);
  assert.equal(deep.x, g.x + g.w / 2 + B.SCALE_BAR.gizmoGap, 'clear of the gizmo');
  assert.equal(deep.y + deep.h, g.y + g.h / 2, 'level with the gizmo bottom');
});
