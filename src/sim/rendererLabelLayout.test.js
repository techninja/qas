/**
 * Label placement over the clouds (canvas-first-ui task 23.4, Req 31.16,
 * 31.17; design §24): in a dense scene no two placed labels overlap, none
 * covers an obstacle (a Nucleus_Marker, a molecule-name pill) or leaves the
 * canvas, and every placed label lies within the leader limit of its anchor;
 * a label with room takes its preferred side with no leader, or its anchor
 * when it may be centred there; and the preferred side is the widest gap
 * between an atom's bonds and lobes.
 * **Validates: Requirements 31.16, 31.17**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUT, nearestOnBox, overlaps, placeLabels } from '#sim/rendererLabelLayout.js';
import { DEFAULT_SIDE, markSide, sideAngle, sideMasks } from '#sim/rendererLabelSides.js';

/** A seeded uniform generator in [0, 1). @param {number} seed */
function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}
const BOUNDS = { w: 480, h: 320 };
const deg = (/** @type {number} */ d) => (d * Math.PI) / 180;
/** Angle difference, rad, in [0, π]. @param {number} a @param {number} b */
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** A dense scene: `n` atoms in the canvas with marker obstacles and label boxes. @param {number} n @param {number} seed */
function scene(n, seed) {
  const r = rng(seed);
  const atoms = Array.from({ length: n }, () => ({ x: 20 + r() * 440, y: 20 + r() * 280 }));
  const obstacles = atoms.map((a) => ({ x: a.x, y: a.y, w: 7.2, h: 7.2 }));
  obstacles.push({ x: 240, y: 160, w: 90, h: 27 }); // a molecule-name pill
  const items = atoms.map((a) => ({
    ax: a.x,
    ay: a.y,
    w: 8 + Math.floor(r() * 5) * 7,
    h: 13,
    angle: r() * 2 * Math.PI - Math.PI,
    gap: 6.8,
    centre: r() < 0.2,
  }));
  return { items, obstacles };
}

test('a dense scene: no overlaps, inside the canvas, every label within the leader limit', () => {
  for (const [n, seed] of [
    [60, 1],
    [180, 7],
    [400, 23],
  ]) {
    const { items, obstacles } = scene(n, seed);
    const placed = placeLabels(items, obstacles, BOUNDS);
    const ok = placed.filter((p) => p.ok);
    assert.equal(placed.length, n);
    for (let i = 0; i < ok.length; i++) {
      const p = ok[i];
      for (let j = i + 1; j < ok.length; j++)
        assert.ok(!overlaps(p, ok[j]), `labels ${i} and ${j} overlap (n ${n})`);
      for (const o of obstacles) assert.ok(!overlaps(p, o), `label ${i} covers an obstacle`);
      assert.ok(p.x - p.w / 2 >= 0 && p.x + p.w / 2 <= BOUNDS.w, 'inside the canvas, x');
      assert.ok(p.y - p.h / 2 >= 0 && p.y + p.h / 2 <= BOUNDS.h, 'inside the canvas, y');
    }
    placed.forEach((p, i) => {
      if (!p.ok) return;
      const [x, y] = nearestOnBox(p, items[i].ax, items[i].ay);
      const lead = Math.hypot(x - items[i].ax, y - items[i].ay);
      assert.ok(Math.abs(lead - p.lead) < 1e-9 && lead <= LAYOUT.maxLeader, `lead ${lead}`);
    });
    const dropped = n - ok.length;
    if (n === 60) assert.ok(ok.length >= 0.9 * n, `sparse: ${ok.length} of ${n} placed`);
    if (n === 400) assert.ok(dropped > 0, 'the densest scene leaves some labels out');
    assert.ok(
      ok.some((p) => p.lead > LAYOUT.leaderMin),
      `n ${n}: some labels need a leader`,
    );
  }
});

test('room to spare: the preferred side at the gap with no leader, or centred on the anchor', () => {
  const item = { ax: 200, ay: 150, w: 20, h: 13, angle: deg(-45), gap: 6.8 };
  const [p] = placeLabels([item], [{ x: 200, y: 150, w: 7.2, h: 7.2 }], BOUNDS);
  assert.ok(p.ok && p.lead <= item.gap + 1e-9 && p.lead <= LAYOUT.leaderMin, `lead ${p.lead}`);
  assert.ok(turn(Math.atan2(p.y - 150, p.x - 200), item.angle) < deg(10), 'upper right');
  const [c] = placeLabels([{ ...item, centre: true }], [], BOUNDS);
  assert.deepEqual([c.x, c.y, c.lead], [200, 150, 0], 'on the anchor');
  // Blocked on the preferred side: the next free direction, still beside the anchor.
  const wall = { x: 222, y: 128, w: 30, h: 30 };
  const [q] = placeLabels([item], [wall], BOUNDS);
  assert.ok(q.ok && !overlaps(q, wall) && q.lead <= LAYOUT.maxLeader);
  // Hemmed in on every side within the limit: left out.
  const cage = { x: 200, y: 150, w: 2 * LAYOUT.maxLeader + 60, h: 2 * LAYOUT.maxLeader + 40 };
  assert.equal(placeLabels([item], [cage], BOUNDS)[0].ok, false);
});

test('the preferred side: the widest gap between the bonds and lobes, else upper right', () => {
  assert.equal(sideAngle(0), DEFAULT_SIDE);
  // Water face on: H below at 52° and 128° (screen y down), the lone pairs above (−90°).
  const m = new Map();
  for (const a of [52, 128, -90]) markSide(m, 1, deg(a));
  const side = sideAngle(/** @type {number} */ (m.get(1)));
  for (const a of [52, 128, -90]) assert.ok(turn(side, deg(a)) > deg(60), `clear of ${a}°`);
  // A lone H bonded to the right: the label goes to the left half.
  const h = new Map();
  markSide(h, 2, 0);
  assert.ok(turn(sideAngle(/** @type {number} */ (h.get(2))), Math.PI) <= deg(70));
  // From the bonds of the view atoms and the drawn lobes (a non-centred lobe up from atom 1).
  const byId = new Map([
    [1, { _sx: 100, _sy: 100 }],
    [2, { _sx: 140, _sy: 100 }],
  ]);
  const lobes = { f: new Float64Array([1, -1, 8, 0, 100, 70, 100, 100, 1, 0, 1, 0]), keys: ['lone2'], n: 1 }; // prettier-ignore
  const masks = sideMasks([{ a: 1, b: 2 }], byId, 1, lobes);
  const s1 = sideAngle(/** @type {number} */ (masks.get(1)));
  assert.ok(turn(s1, 0) > deg(60) && turn(s1, deg(-90)) > deg(60), `atom 1: ${s1}`);
  const s2 = sideAngle(/** @type {number} */ (masks.get(2)));
  assert.ok(turn(s2, Math.PI) > deg(60), `atom 2 away from its bond: ${s2}`);
  const far = sideMasks([{ a: 1, b: 2 }], byId, 0.05, null);
  assert.equal(far.size, 0, 'a bond longer than 400 pm on screen wraps the box: no side');
});
