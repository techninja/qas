/**
 * Contact_Partner collision clicks (tasks 17.2, 26.4): a click needs two
 * fragments within the contact distance (the van der Waals σ, minimum image)
 * whose centre-of-mass velocities change oppositely along their separation
 * axis, each by at least COLLISION_DV. A lone fragment with a big kick, a
 * pair too far apart, and a Trap pull with no kicked partner make none; a
 * vibrating molecule's centre of mass is steady; fragments in a bond event
 * are skipped; and nothing is derived without a previous Snapshot of the
 * same epoch at an earlier frame.
 *
 * **Validates: Requirements 23.4, 23.6, 23.8, 33.17, 33.18**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLLISION_DV, CONTACT_K, createEventReader } from './audioEvents.js';
import { contactDistance } from './audioEventsHit.js';
import { speciesWavenumber } from './audioPitch.js';
import { fakeSnapshot } from './audioSnapKit.js';

const [H, O, Cl, Ar] = [0, 3, 9, 10]; // Snapshot element indices (EL_SYMBOLS order)
const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1e-9;

/**
 * Frames 1 and 2 of an O (id 5) and an H (id 9) `gap` pm apart on x, kicked
 * by `dv5` and `dv9` pm/fs between them, beside a vibrating H₂ (ids 6–7).
 */
function bounce(dv5 = -2, dv9 = 3, gap = 150, extra = {}) {
  const at = (/** @type {number} */ s) => [
    { id: 5, el: O, mass: 16, x: 300, vx: 1 + s * dv5 },
    { id: 9, el: H, x: 300 + gap, vx: -1 + s * dv9 },
    { id: 6, x: 1200, vx: 3 - 6 * s },
    { id: 7, x: 1274, vx: -3 + 6 * s },
  ];
  const r = createEventReader();
  r.read(fakeSnapshot({ frame: 1, atoms: at(0), bonds: [[6, 7]] }));
  return r.read(fakeSnapshot({ frame: 2, atoms: at(1), bonds: [[6, 7]], ...extra })).collisions;
}

test('two fragments in contact with opposing kicks make one click at their contact point', () => {
  assert.ok(150 < contactDistance(O, H) && contactDistance(O, H) === (CONTACT_K * 272) / 2);
  const hits = bounce();
  assert.equal(hits.length, 1, 'one click, and none for the vibrating H₂');
  const [hit] = hits;
  assert.deepEqual([hit.kind, hit.ids, hit.x, hit.y, hit.z], ['collision', [5, 9], 375, 0, 0]);
  assert.ok(near(hit.speed, 2.5), 'the mean kick along the axis');
  assert.ok(near(hit.energy, 0.5 * (16 * 4 + 1.008 * 9)), '½·M·u² of both, kJ/mol');
  assert.equal(hit.wn, speciesWavenumber(16 + 1.008));
  assert.equal(bounce(2, -3).length, 1, 'pulled together: the exchange is still opposite');
  assert.deepEqual(bounce(2, 3), [], 'kicked the same way: no exchange');
  assert.deepEqual(bounce(-2, 0.5), [], 'the partner kicked below COLLISION_DV');
  assert.ok(0.5 < COLLISION_DV);
  const events = [[9, 6, 1]];
  assert.deepEqual(bounce(-2, 3, 150, { events }), [], 'a fragment in a bond event is skipped');
});

test('a lone fragment with a big kick, or a pair too far apart, makes no click', () => {
  assert.deepEqual(bounce(-2, 3, 400), [], '400 pm apart: past the contact distance');
  const r = createEventReader();
  const lone = (/** @type {number} */ frame, /** @type {number} */ vx) =>
    r.read(fakeSnapshot({ frame, atoms: [{ id: 1, el: H, x: 500, vx }] })).collisions;
  lone(1, 0);
  assert.deepEqual(lone(2, 8), [], 'a thermostat-sized kick or bigger, with no partner');
});

test('a Trap pull on one fragment makes no click, even beside an unkicked neighbour', () => {
  const at = (/** @type {number} */ v) => [
    { id: 1, el: H, x: 500, vx: v },
    { id: 2, el: Cl, mass: 35, x: 627, vx: v },
    { id: 3, el: Ar, mass: 40, x: 827 },
  ];
  assert.ok(200 < contactDistance(Cl, Ar), 'the argon is in contact with the Cl');
  const r = createEventReader();
  r.read(fakeSnapshot({ frame: 1, atoms: at(0), bonds: [[1, 2]] }));
  assert.deepEqual(
    r.read(fakeSnapshot({ frame: 2, atoms: at(9), bonds: [[1, 2]] })).collisions,
    [],
  );
});

test('contact is judged on the minimum image across the periodic boundary', () => {
  const at = (/** @type {number} */ s) => [
    { id: 5, el: O, mass: 16, x: 1950, vx: -2 * s },
    { id: 9, el: H, x: 40, vx: 3 * s },
  ];
  const r = createEventReader();
  r.read(fakeSnapshot({ frame: 1, atoms: at(0) }));
  const [hit, more] = r.read(fakeSnapshot({ frame: 2, atoms: at(1) })).collisions;
  assert.ok(hit && !more, 'one click: 90 pm apart through the boundary');
  assert.equal(hit.x, 1995, 'at the wrapped contact point');
  const wide = createEventReader();
  wide.read(fakeSnapshot({ frame: 1, atoms: at(0), box: [0, 2000, 2000] }));
  assert.deepEqual(wide.read(fakeSnapshot({ frame: 2, atoms: at(1), box: [0, 2000, 2000] })).collisions, [], 'no wrap on x: 1910 pm apart'); // prettier-ignore
});

test('a fragment is judged by its centre of mass, as a whole', () => {
  const water = (/** @type {number} */ frame, /** @type {number} */ h, /** @type {number} */ ar) =>
    fakeSnapshot({
      frame,
      atoms: [
        { id: 5, el: O, mass: 16, x: 1000, vx: 2 },
        { id: 6, el: H, x: 940, y: 70, vx: h },
        { id: 7, el: H, x: 940, y: -70, vx: h },
        { id: 8, el: Ar, mass: 40, x: 1220, vx: ar },
      ],
      bonds: [
        [5, 6],
        [5, 7],
      ],
    });
  const r = createEventReader();
  r.read(water(1, 3, 0));
  assert.deepEqual(r.read(water(2, 3, -2)).collisions, [], 'the water did not change');
  const [hit] = r.read(water(3, 3 - 40, 2)).collisions;
  const u = (2 * 1.008 * 40) / (16 + 2 * 1.008);
  assert.ok(hit && near(hit.speed, (u + 4) / 2), 'the H atoms move the whole water, O–Ar the axis');
});

test('no collisions across a new epoch, a repeated frame, or for an atom new to this Snapshot', () => {
  const pair = (/** @type {object} */ spec, s = 1) =>
    fakeSnapshot({
      atoms: [
        { id: 5, el: O, mass: 16, x: 300, vx: -2 * s },
        { id: 9, el: H, x: 450, vx: 3 * s },
      ],
      ...spec,
    });
  const r = createEventReader();
  assert.deepEqual(r.read(pair({ frame: 4 }, 0)).collisions, [], 'no previous Snapshot');
  assert.deepEqual(r.read(pair({ frame: 4 })).collisions, [], 'the same frame again');
  assert.deepEqual(r.read(pair({ epoch: 2, frame: 5 }, 0)).collisions, [], 'a new epoch');
  assert.equal(r.read(pair({ epoch: 2, frame: 6 })).collisions.length, 1, 'the control');
  r.reset();
  assert.deepEqual(r.read(pair({ epoch: 2, frame: 9 }, 0)).collisions, [], 'after a reset');
  const grown = createEventReader();
  grown.read(fakeSnapshot({ frame: 1, atoms: [{ id: 5, el: O, mass: 16, x: 300 }] }));
  assert.deepEqual(grown.read(pair({ frame: 2 })).collisions, [], 'atom 9 is new: no partner');
});
