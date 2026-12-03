/**
 * Focal_Slab (canvas-first-ui task 14.1, Req 20.1–20.3, 20.5, 20.6): the
 * in-slab test, the blur/dim factor growing with the depth distance, the
 * setters clamped to the box z range, pick gating in the 3D view, and the 2D
 * orthographic view as the thin midplane slab holding every z ≈ 0 atom.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView, pickAtom, setSlabDepth, setSlabThickness } from '#sim/renderView.js';
import { worldToScreen } from '#sim/renderTransform.js';
import * as S from '#sim/renderSlab.js';

const { focalSlab, slabFactor } = S;
const CANVAS = { width: 900, height: 520 };
const D = 2400;
/** Spread in x and y so no two are within the pick radius; z from the back to the front face. */
const ATOMS = [
  { id: 1, symbol: 'O', mass: 15.999, x: 600, y: 600, z: 0 },
  { id: 2, symbol: 'H', mass: 1.008, x: 1200, y: 900, z: 150 },
  { id: 3, symbol: 'C', mass: 12.011, x: 1800, y: 1500, z: -700 },
  { id: 4, symbol: 'N', mass: 14.007, x: 900, y: 1700, z: 1000 },
];

beforeEach(() => {
  Object.assign(SimState, { domainW: 2400, domainH: 2400, domainDepth: D, pxPerPm: 0.2 });
  SimState.atoms = ATOMS.map((a) => ({ ...a }));
  SimState.selectedAtomId = null;
  SimState.view = { mode: 'persp', locality: 1, slabDepth: 0, slabThickness: 400 };
});

test('in the 3D view an atom is in the slab iff its depth is within half the thickness', () => {
  const slab = focalSlab({ mode: 'persp', slabDepth: 300, slabThickness: 400 }, D);
  assert.deepEqual(slab, { active: true, depth: 300, thickness: 400, half: 200 });
  for (const z of [100, 101, 300, 499.9, 500])
    assert.equal(slabFactor(z, slab).inSlab, true, `z ${z}`);
  for (const z of [99.9, -1200, 500.1, 1200])
    assert.equal(slabFactor(z, slab).inSlab, false, `z ${z}`);
  assert.deepEqual(slabFactor(320, slab), { inSlab: true, dim: 0, blur: 0 }, 'sharp in the slab');
});

test('blur and dim are 0 inside and grow with the depth distance outside, on both sides', () => {
  for (const [depth, thickness] of [
    [0, 400],
    [-800, 120],
    [900, 50],
    [0, 2400],
  ]) {
    const slab = focalSlab({ mode: 'persp', slabDepth: depth, slabThickness: thickness }, D);
    let prev = { dim: 0, blur: 0 };
    for (let d = 0; d <= 2400; d += 7) {
      const up = slabFactor(depth + d, slab);
      const down = slabFactor(depth - d, slab);
      assert.deepEqual(up, down, `symmetric at distance ${d}`);
      assert.ok(up.dim >= prev.dim && up.blur >= prev.blur, `non-decreasing at ${d}`);
      if (d <= slab.half) assert.deepEqual([up.dim, up.blur], [0, 0]);
      else {
        assert.ok(up.dim >= S.DIM_EDGE && up.dim < S.DIM_MAX, `dim ${up.dim} at ${d}`);
        assert.ok(up.blur >= S.BLUR_EDGE && up.blur <= 1, `blur ${up.blur} at ${d}`);
      }
      prev = up;
    }
  }
  const slab = focalSlab({ mode: 'persp' }, D);
  const [near, far] = [slabFactor(slab.half + 100, slab), slabFactor(slab.half + 900, slab)];
  assert.ok(far.dim > near.dim && far.blur > near.blur, 'further out: more blurred and dimmer');
});

test('the 2D view is the thin midplane slab: every z ≈ 0 atom is in it, sharp', () => {
  const slab = focalSlab({ mode: 'ortho', slabDepth: 700, slabThickness: 100 }, D);
  assert.deepEqual(slab, { active: false, depth: 0, thickness: 0, half: 0 });
  for (const z of [0, 1e-9, -0.4, 0.4, 3])
    assert.deepEqual(slabFactor(z, slab), { inSlab: true, dim: 0, blur: 0 });
  // The orthographic projection draws every atom in that plane: a 2D view draws all sharp, as before.
  SimState.view = { mode: 'ortho', locality: 1, slabDepth: 700, slabThickness: 100 };
  SimState.atoms = ATOMS.map((a, i) => ({ ...a, z: (i - 1.5) * 0.2 }));
  const v = buildView(CANVAS);
  assert.equal(v.atoms.length, ATOMS.length);
  for (const a of v.atoms)
    assert.deepEqual([a._inSlab, a._dim, a._blur], [true, 0, 0], `atom ${a.id}`);
  // A box with no depth has no 3D slab either.
  assert.equal(focalSlab({ mode: 'persp', slabThickness: 100 }, 0).active, false);
});

test('setSlabDepth and setSlabThickness clamp to the box z range; defaults are the midplane and 400 pm', () => {
  assert.deepEqual(focalSlab({ mode: 'persp' }, D), {
    active: true,
    depth: 0,
    thickness: 400,
    half: 200,
  });
  assert.equal(setSlabDepth(5000), D / 2);
  assert.equal(setSlabDepth(-5000), -D / 2);
  assert.equal(setSlabDepth(Number.NaN), 0);
  assert.equal(setSlabDepth(-640), -640);
  assert.equal(setSlabThickness(1e6), D);
  assert.equal(setSlabThickness(1), S.SLAB_MIN_PM);
  assert.equal(setSlabThickness(-3), S.SLAB_DEFAULT_PM);
  assert.equal(setSlabThickness(260), 260);
  assert.deepEqual([SimState.view.slabDepth, SimState.view.slabThickness], [-640, 260]);
  // A stored slab beyond a smaller box is clamped where it is used.
  const small = focalSlab({ mode: 'persp', slabDepth: -900, slabThickness: 900 }, 600);
  assert.deepEqual(small, { active: true, depth: -300, thickness: 600, half: 300 });
});

/** Screen point of world atom `a` in the last built view. */
const screenOf = (v, a) => worldToScreen(v.xf, a.x, a.y, a.z);

test('in the 3D view only in-slab atoms are picked; in 2D the same points pick every atom', () => {
  const v = buildView(CANVAS);
  const inSlab = v.atoms.filter((a) => a._inSlab).map((a) => a.id);
  assert.deepEqual(inSlab.sort(), [1, 2], 'z 0 and 150 in the 400 pm slab at the midplane');
  for (const a of SimState.atoms) {
    const [sx, sy] = screenOf(v, a);
    assert.equal(
      pickAtom(sx, sy, 32)?.id ?? null,
      inSlab.includes(a.id) ? a.id : null,
      `atom ${a.id}`,
    );
  }
  const back = SimState.atoms[2];
  const [bx, by] = screenOf(v, back);
  assert.ok(
    v.byId.get(3)._blur > 0 && v.byId.get(3)._dim > 0,
    'out of the slab: blurred and dimmed',
  );
  setSlabDepth(-700); // focus on the back atom
  buildView(CANVAS);
  assert.equal(pickAtom(bx, by, 32)?.id, 3, 'pickable once the slab reaches it');
  SimState.view.mode = 'ortho';
  const flat = buildView(CANVAS);
  for (const a of SimState.atoms) {
    const [sx, sy] = screenOf(flat, a);
    assert.equal(pickAtom(sx, sy, 32)?.id, a.id, `2D: atom ${a.id}`);
  }
});

test('a switch between the 2D and 3D views keeps the Selection, the scene and the slab', () => {
  Object.assign(SimState, { selectedAtomId: 4, selectedMoleculeIds: [4] });
  setSlabDepth(450);
  const atoms = structuredClone(SimState.atoms);
  for (const mode of ['ortho', 'persp', 'ortho']) {
    SimState.view.mode = mode;
    buildView(CANVAS);
    assert.deepEqual([SimState.selectedAtomId, SimState.selectedMoleculeIds], [4, [4]], mode);
    assert.deepEqual(SimState.atoms, atoms, `${mode}: scene unchanged`);
    assert.deepEqual([SimState.view.slabDepth, SimState.view.slabThickness], [450, 400]);
  }
});
