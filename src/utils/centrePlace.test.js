/**
 * The Centre_Place point (task 34.1; Req 43.8, 43.9; design §36): examples of the
 * visiting order (the Fit_Rect centre, then the rings counter-clockwise from angle 0),
 * the skipped candidates outside the Fit_Rect, and null for a full view.
 * **Validates: Requirements 43.8, 43.9**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centreCandidates, centrePlacePoint, inRect } from '#utils/centrePlace.js';

const RECT = { x: 100, y: 0, w: 800, h: 600 }; // centre (500, 300)
const close = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-9;

test('the centre when it is free, else the first free ring point counter-clockwise from angle 0', () => {
  assert.deepEqual(
    centrePlacePoint(RECT, () => true, 32),
    { x: 500, y: 300 },
  );
  const taken = [{ x: 500, y: 300 }];
  const free = (p) => !taken.some((q) => close(p, q));
  assert.ok(close(centrePlacePoint(RECT, free, 32), { x: 532, y: 300 }), 'ring 1, angle 0');
  taken.push({ x: 532, y: 300 });
  const up = { x: 500 + 32 * Math.cos(Math.PI / 3), y: 300 - 32 * Math.sin(Math.PI / 3) };
  assert.ok(
    close(centrePlacePoint(RECT, free, 32), up),
    'then 60° counter-clockwise, up on screen',
  );
});

test('ring k has 6k points; the rings stop at the half-diagonal and skip points outside', () => {
  const square = { x: 0, y: 0, w: 200, h: 200 };
  const pts = [...centreCandidates(square, 50)];
  // Rings 1 and 2 (r ≤ 100) lie inside, edges included; ring 3 (r = 150) passes the
  // half-diagonal (141.4), so the visit stops.
  assert.equal(pts.length, 1 + 6 + 12);
  assert.equal(
    pts.every((p) => inRect(square, p)),
    true,
  );
  const thin = [...centreCandidates({ x: 0, y: 0, w: 40, h: 400 }, 32)];
  assert.equal(
    thin.some((p) => close(p, { x: 52, y: 200 })),
    false,
    'right of the rect: skipped',
  );
  assert.equal(
    thin.every((p) => inRect({ x: 0, y: 0, w: 40, h: 400 }, p)),
    true,
  );
  const at60 = { x: 20 + 32 * Math.cos(Math.PI / 3), y: 200 - 32 * Math.sin(Math.PI / 3) };
  assert.ok(close(thin[1], at60), 'the first ring point inside is the 60° one');
});

test('null for a full view, an unusable rect, or no free point; the centre only for a bad step', () => {
  assert.equal(
    centrePlacePoint(RECT, () => false, 32),
    null,
  );
  assert.equal(
    centrePlacePoint({ x: 0, y: 0, w: 0, h: 600 }, () => true, 32),
    null,
  );
  assert.equal(
    centrePlacePoint({ x: 0, y: 0, w: NaN, h: 600 }, () => true, 32),
    null,
  );
  for (const step of [0, -5, NaN, Infinity])
    assert.deepEqual([...centreCandidates(RECT, step)], [{ x: 500, y: 300 }], `step ${step}`);
});
