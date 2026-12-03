/**
 * Splat instances from a Snapshot (canvas-first-ui task 15.1, Req 21.3,
 * 21.4, 21.6): one instance per charge state and per bond, placed by the
 * shared Camera transform, oriented on the first bond, culled off-screen,
 * dimmed and blurred outside the Focal_Slab, and electron-conserving.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { viewTransform, worldToScreen } from '#sim/renderTransform.js';
import { focalSlab, slabFactor } from '#sim/renderSlab.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { INST_FLOATS, buildInstances } from '#sim/splat/splatInstances.js';
import { createRegistry } from '#sim/splat/splatRegistry.js';

const BOX = [2000, 1200, 600];
const CANVAS = { width: 1000, height: 600 };
const EL = (/** @type {string} */ s) => EL_SYMBOLS.indexOf(s);

/**
 * Snapshot of atoms [symbol, x, y, z, q] (ids 1…n) and bonds [i, j] (0-based).
 * @param {[string, number, number, number, number][]} atoms @param {[number, number][]} bonds
 */
function snapshot(atoms, bonds) {
  const a = new Float64Array(atoms.length * ATOM_STRIDE);
  atoms.forEach(([s, x, y, z, q], k) =>
    a.set([k + 1, EL(s), 1, q, x, y, z, 0, 0, 0, NaN], k * ATOM_STRIDE),
  );
  const b = new Float64Array(bonds.length * BOND_STRIDE);
  bonds.forEach(([i, j], k) => b.set([i + 1, j + 1, 400, 96, 2], k * BOND_STRIDE));
  return { nAtoms: atoms.length, atoms: a, nBonds: bonds.length, bonds: b, box: BOX };
}
const view = (mode = 'ortho', cam = {}) => {
  const xf = viewTransform(
    CANVAS,
    { ppm: 0.5, box: BOX, focus: [1000, 600, 0], persp: mode === 'persp' },
    cam,
  );
  return {
    xf,
    radius: Infinity,
    slab: focalSlab({ mode, slabDepth: 0, slabThickness: 100 }, BOX[2]),
  };
};
/** Instance records as objects. @param {{ data: Float32Array, count: number }} r */
const rows = (r) =>
  Array.from({ length: r.count }, (_, i) => {
    const d = r.data.subarray(i * INST_FLOATS, (i + 1) * INST_FLOATS);
    return {
      sx: d[0],
      sy: d[1],
      k: d[2],
      slot: d[3],
      e3: [d[12], d[13], d[14]],
      w: d[11],
      blur: d[15],
      frac: d[19],
    };
  });
const WATER = snapshot(
  [
    ['O', 1000, 600, 0, -0.8],
    ['H', 1096, 600, 0, 0.4],
    ['H', 975, 693, 0, 0.4],
  ],
  [
    [0, 1],
    [0, 2],
  ],
);

test('water: two O charge states, one H state each, two bonds, at the Camera positions', () => {
  const reg = createRegistry(64);
  const v = view();
  const r = rows(buildInstances(WATER, v, reg));
  assert.equal(r.length, 2 + 1 + 1 + 2);
  const [sx, sy] = worldToScreen(v.xf, 1096, 600, 0);
  assert.ok(
    r.some((x) => Math.abs(x.sx - sx) < 1e-3 && Math.abs(x.sy - sy) < 1e-3),
    'H1 placed',
  );
  // O's frame z points at its first bond partner (+x); the O–H bond instance points from H to O.
  assert.ok(Math.abs(r[0].e3[0] - 1) < 1e-6 && Math.abs(r[0].e3[1]) < 1e-6, `O e3 ${r[0].e3}`);
  const bond = r.find((x) => reg.bySlot[x.slot].key.startsWith('bond'));
  assert.ok(bond && bond.e3[0] < 0, 'H → O');
  assert.ok(
    r.every((x) => x.blur === 0),
    'the 2D view is all in the slab',
  );
});

test('the drawn electrons are conserved between atoms and bonds', () => {
  const reg = createRegistry(64);
  const r = rows(buildInstances(WATER, view(), reg));
  const drawn = r.reduce((t, x) => t + x.w * reg.bySlot[x.slot].electrons, 0);
  assert.ok(Math.abs(drawn - (6.8 + 0.6 + 0.6)) < 1e-4, `drawn ${drawn}`);
});

test('ions draw their own shells; off-screen atoms are culled', () => {
  const reg = createRegistry(64);
  const s = snapshot(
    [
      ['Na', 900, 600, 0, 1],
      ['Cl', 1100, 600, 0, -1],
      ['O', 1000, 600 + 1200 * 0.45, 0, 0],
    ],
    [],
  );
  const v = view('ortho', { zoom: 4 });
  const r = rows(buildInstances(s, v, reg));
  assert.equal(r.length, 2, 'the O far off the zoomed canvas is culled');
  assert.deepEqual(
    r.map((x) => reg.bySlot[x.slot].electrons),
    [8, 8],
    'Na⁺ 2s²2p⁶ and Cl⁻ 3s²3p⁶',
  );
});

test('outside the Focal_Slab: dimmed and blurred by slabFactor', () => {
  const reg = createRegistry(64);
  const s = snapshot(
    [
      ['O', 1000, 600, 0, 0],
      ['O', 1100, 600, 250, 0],
    ],
    [],
  );
  const v = view('persp');
  const [inside, outside] = rows(buildInstances(s, v, reg));
  const f = slabFactor(250, v.slab);
  assert.deepEqual([inside.w, inside.blur], [1, 0]);
  assert.ok(Math.abs(outside.w - (1 - f.dim)) < 1e-6 && Math.abs(outside.blur - f.blur) < 1e-6);
  assert.ok(outside.frac < inside.frac, 'blurred clouds draw fewer, wider points');
});
