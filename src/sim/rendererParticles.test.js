/**
 * Radiation_Particle sprites (subatomic-expansion task 3.13; Req 18.3–18.5):
 * the mirror copies a Snapshot's particle block (none with the layer off or
 * from a version-1 Snapshot); `spritePoints` projects each kind's particles
 * through the drawn view, wrapped about its centre, skips photons and the
 * off-canvas ones; each drawn kind has its own shape as well as colour, the
 * neutron faint; and nothing is drawn while the layer is off.
 * **Validates: Requirements 18.3, 18.4, 18.5**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { PARTICLE_KINDS, PARTICLE_STRIDE } from './simProtocolLayout.js';
import { clearParticles, mirrorParticles, mirroredParticles } from './particleMirror.js';
import { SPRITES, drawParticles, spritePoints } from './rendererParticles.js';

const kind = (/** @type {string} */ k) => PARTICLE_KINDS.indexOf(k);
/** A Snapshot with particle records `[id, kind name, x, y, z]`. */
function snap(rows, subatomic = true) {
  const P = new Float64Array(rows.length * PARTICLE_STRIDE);
  rows.forEach(([id, k, x, y, z], i) => P.set([id, kind(k), x, y, z, 1], i * PARTICLE_STRIDE));
  return /** @type {any} */ ({ subatomic, particles: P, nParticles: rows.length });
}
/** A 2D view of a 2000 × 1200 box at 0.5 px/pm, centred. */
const VIEW = {
  box: [2000, 1200, 0],
  focus: [1000, 600, 0],
  project: (/** @type {number} */ x, /** @type {number} */ y) => [x / 2, y / 2, 1],
};

beforeEach(() => {
  clearParticles();
  SimState.subatomic = true;
});

test('the mirror copies the block, and holds none with the layer off or from a v1 Snapshot', () => {
  mirrorParticles(snap([[4, 'alpha', 10, 20, 0]]));
  const { buf, n } = mirroredParticles();
  assert.deepEqual([n, ...buf.subarray(0, PARTICLE_STRIDE)], [1, 4, kind('alpha'), 10, 20, 0, 1]);
  mirrorParticles(snap([[4, 'alpha', 10, 20, 0]], false));
  assert.equal(mirroredParticles().n, 0, 'layer off');
  mirrorParticles(/** @type {any} */ ({ subatomic: true, particles: null, nParticles: 0 }));
  assert.equal(mirroredParticles().n, 0, 'version 1');
});

test('spritePoints projects each kind, wraps about the view centre, skips photons and off-canvas', () => {
  const rows = [
    [1, 'electron', 400, 200, 0],
    [2, 'positron', 800, 200, 0],
    [3, 'alpha', 1200, 600, 0],
    [4, 'proton', 1600, 1000, 0],
    [5, 'neutron', 100, 100, 0],
    [6, 'photon', 900, 600, 0],
    [7, 'electron', 1990, 600, 0],
  ];
  mirrorParticles(snap(rows));
  const pts = spritePoints(VIEW, 1000, 600);
  assert.deepEqual(
    Object.fromEntries(pts),
    {
      electron: [200, 100, 1, 995, 300, 1],
      positron: [400, 100, 1],
      alpha: [600, 300, 1],
      proton: [800, 500, 1],
      neutron: [50, 50, 1],
    },
    'no photon sprite (task 3.29)',
  );
  const small = spritePoints(VIEW, 500, 300);
  assert.deepEqual(
    small.get('electron'),
    [200, 100, 1],
    'the edge electron is off a smaller canvas',
  );
  // A locality view centred near x = 100 wraps an x = 1995 particle to x = −5.
  const local = { ...VIEW, center: [100, 600, 0], project: (x, y) => [x, y, 1] };
  mirrorParticles(snap([[7, 'electron', 1995, 600, 0]]));
  assert.deepEqual(spritePoints(local, 2000, 2000).get('electron'), [-5, 600, 1]);
});

test('each kind differs in shape as well as colour; the neutron is faint', () => {
  const shapes = Object.values(SPRITES).map((s) => s.shape);
  assert.equal(new Set(shapes).size, shapes.length);
  assert.equal(new Set(Object.values(SPRITES).map((s) => s.color)).size, shapes.length);
  assert.ok(SPRITES.neutron.alpha < 0.5 && SPRITES.alpha.r > SPRITES.electron.r);
  assert.deepEqual(Object.keys(SPRITES).sort(), [
    'alpha',
    'electron',
    'neutron',
    'positron',
    'proton',
  ]);
});

test('drawParticles draws one path per kind, and nothing while the layer is off', () => {
  /** @type {string[]} */
  const ops = [];
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) => (k in Object.prototype ? undefined : (...a) => ops.push(String(k))),
      set: () => true,
    },
  );
  mirrorParticles(
    snap([
      [1, 'electron', 400, 200, 0],
      [2, 'electron', 500, 200, 0],
      [3, 'alpha', 1, 1, 0],
    ]),
  );
  drawParticles(/** @type {any} */ (ctx), { view: VIEW, w: 1000, h: 600 });
  assert.equal(ops.filter((o) => o === 'beginPath').length, 3, 'electrons, the α, its rim');
  assert.equal(ops.filter((o) => o === 'arc').length, 4);
  ops.length = 0;
  SimState.subatomic = false;
  drawParticles(/** @type {any} */ (ctx), { view: VIEW, w: 1000, h: 600 });
  assert.deepEqual(ops, [], 'layer off (Req 18.5)');
});
