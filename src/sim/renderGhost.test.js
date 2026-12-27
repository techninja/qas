/**
 * Periodic_Ghost fade and cull, the pure part (canvas-first-ui task 28.3;
 * design §29): `ghostAlpha` is the base 0.28 at the box edge, falls
 * monotonically and smoothly, and is 0 at and beyond the Ghost_Margin;
 * the margin is renderFit.js's GHOST_MARGIN_FRAC of the drawn box; a ghost
 * tile is cut to its margin band and skipped when that band misses the
 * canvas. Property 42 itself is task 28.5's.
 * **Validates: Requirements 36.2, 36.3, 36.9**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GHOST_MARGIN_FRAC as FIT_MARGIN } from '#sim/renderFit.js';
import * as G from '#sim/renderGhost.js';

const BOX = { x: 100, y: 50, w: 800, h: 500 }; // a drawn box, px
const M = G.ghostMargin(BOX); // 96 × 60 px

test('the margin is the Zoom_Fit Ghost_Margin, 0.12 of the drawn box on each axis', () => {
  assert.equal(G.GHOST_MARGIN_FRAC, FIT_MARGIN);
  assert.equal(G.GHOST_MARGIN_FRAC, 0.12);
  assert.deepEqual(M, { x: 0.12 * 800, y: 0.12 * 500 });
});

test('ghostAlpha: 0.28 at the edge, a smooth monotone fall, 0 at and beyond the margin', () => {
  const m = 96;
  assert.equal(G.GHOST_ALPHA, 0.28);
  assert.equal(G.ghostAlpha(0, m), 0.28);
  assert.equal(G.ghostAlpha(-20, m), 0.28, 'inside the box edge: the base alpha');
  let prev = Infinity;
  for (let i = 0; i <= 200; i++) {
    const a = G.ghostAlpha((i / 200) * m, m);
    assert.ok(a <= prev, `non-increasing at ${i}/200 of the margin`);
    if (i > 0 && i < 200) assert.ok(a < prev && a > 0, 'strictly falling inside the margin');
    prev = a;
  }
  assert.ok(Math.abs(G.ghostAlpha(m / 2, m) - 0.14) < 1e-12, 'half the base at half the margin');
  assert.ok(G.ghostAlpha(0.01 * m, m) > 0.2799, 'flat at the edge (smoothstep)');
  assert.ok(G.ghostAlpha(0.99 * m, m) < 0.0001, 'flat into the margin');
  for (const d of [m, m + 1e-9, 2 * m, 1e6, Infinity]) assert.equal(G.ghostAlpha(d, m), 0);
  assert.equal(G.ghostAlpha(NaN, m), 0);
  assert.equal(G.ghostAlpha(0, 0), 0, 'no margin, no ghost');
  assert.equal(G.ghostAlpha(5, -1), 0);
});

test('ghostAlphaAt: by the distance outside the drawn box, the lesser of the two axes', () => {
  assert.equal(G.ghostAlphaAt(500, 300, BOX, M), 0.28, 'inside the box');
  assert.equal(G.ghostAlphaAt(900 + 30, 300, BOX, M), G.ghostAlpha(30, M.x), 'right of the box');
  assert.equal(G.ghostAlphaAt(100 - 30, 300, BOX, M), G.ghostAlpha(30, M.x), 'left of it');
  assert.equal(G.ghostAlphaAt(500, 550 + 20, BOX, M), G.ghostAlpha(20, M.y), 'below it');
  const corner = G.ghostAlphaAt(930, 570, BOX, M);
  assert.equal(corner, Math.min(G.ghostAlpha(30, M.x), G.ghostAlpha(20, M.y)));
  assert.equal(G.ghostAlphaAt(900 + M.x, 300, BOX, M), 0, 'at the margin');
  assert.equal(G.ghostAlphaAt(500, 50 - M.y - 1, BOX, M), 0, 'beyond it');
  assert.equal(G.ghostAlphaAt(930, 550 + M.y, BOX, M), 0, 'a corner beyond it on one axis');
});

test('ghostBand: a tile cut to the box grown by the margin', () => {
  const right = G.ghostBand(G.tileRect(BOX, 1, 0), BOX, M);
  assert.deepEqual(right, { x: 900, y: 50, w: M.x, h: 500 });
  const corner = G.ghostBand(G.tileRect(BOX, -1, -1), BOX, M);
  assert.deepEqual(corner, { x: 100 - M.x, y: 50 - M.y, w: M.x, h: M.y });
  assert.equal(G.ghostBand(G.tileRect(BOX, 0, 1), BOX, { x: 0, y: 0 }), null, 'no margin');
});

test('ghostVisible and ghostTiles skip a tile wholly outside the margin or the canvas', () => {
  const band = G.ghostBand(G.tileRect(BOX, 1, 0), BOX, M); // x 900–996
  assert.equal(G.ghostVisible(band, { x: 0, y: 0, w: 1000, h: 600 }), true);
  assert.equal(G.ghostVisible(band, { x: 0, y: 0, w: 880, h: 600 }), false, 'off the canvas');
  assert.equal(
    G.ghostVisible(band, { x: 0, y: 0, w: 880, h: 600 }, 30),
    true,
    'a ghost reaches in',
  );
  assert.equal(
    G.ghostVisible(band, { x: 1010, y: 0, w: 400, h: 600 }, 10),
    false,
    'past the margin',
  );
  assert.equal(G.ghostVisible(null, { x: 0, y: 0, w: 1000, h: 600 }, 99), false);
  const key = (ts) => ts.map((t) => `${t.tx},${t.ty}`).sort();
  // Zoomed out: the canvas holds the box and all its margin, so all eight bands.
  assert.equal(G.ghostTiles(BOX, M, { x: -500, y: -500, w: 2000, h: 1500 }).length, 8);
  // Zoomed in on the box middle: every band is off the canvas, nothing to draw.
  assert.deepEqual(G.ghostTiles(BOX, M, { x: 300, y: 200, w: 300, h: 200 }, 20), []);
  // Over the right edge only: the right band; the corners' bands are above and below the canvas.
  assert.deepEqual(key(G.ghostTiles(BOX, M, { x: 700, y: 200, w: 900, h: 200 }, 20)), ['1,0']);
  // Over the bottom-right corner: the three bands that touch it.
  const near = G.ghostTiles(BOX, M, { x: 850, y: 500, w: 900, h: 900 });
  assert.deepEqual(key(near), ['0,1', '1,0', '1,1']);
  // The canvas beyond the margin (a far pan): every tile is wholly outside it.
  assert.deepEqual(G.ghostTiles(BOX, M, { x: 1000, y: 0, w: 500, h: 600 }), []);
});
