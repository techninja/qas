/**
 * The per-frame list of drawn lobes (canvas-first-ui task 23.4, Req 31.17,
 * 31.19; design §24): `buildLobeInstances` lists each lobe it drew, on both
 * paths alike, with its atom, kind and label, its screen anchor and its
 * nucleus. Water draws 2 σ O–H, 2 lone pairs and each H's 1s; each N of N₂
 * draws a σ N–N, 2 π and a lone pair; an s orbital is centred, a σ lobe
 * points at its partner; the published list is what the overlay reads.
 * **Validates: Requirements 31.17, 31.19**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLobeInstances } from '#sim/splat/splatLobes.js';
import { drawnLobes, hasNodalPlane, lobeEntries, lobeKind, lobeText, publishLobes } from '#sim/splat/splatLobeList.js'; // prettier-ignore
import { viewTransform } from '#sim/renderTransform.js';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

const BOX = [2000, 1200, 600];
const C = [1000, 600, 0];
const half = (104.5 / 2) * (Math.PI / 180);
/** A Snapshot of [symbol, dx, dy, dz, q] atoms about C (ids 1…) and 1-based bonds. */
function snap(atoms, bonds) {
  const A = new Float64Array(atoms.length * ATOM_STRIDE);
  atoms.forEach(
    ([s, x, y, z, q], k) =>
    A.set([k + 1, EL_SYMBOLS.indexOf(s), 1, q, C[0] + x, C[1] + y, C[2] + z, 0, 0, 0, NaN], k * ATOM_STRIDE), // prettier-ignore
  );
  const B = new Float64Array(bonds.length * BOND_STRIDE);
  bonds.forEach(([a, b], i) => B.set([a, b, 459, 100, 2.2], i * BOND_STRIDE));
  return { nAtoms: atoms.length, atoms: A, nBonds: bonds.length, bonds: B };
}
const view = { xf: viewTransform({ width: 600, height: 600 }, { ppm: 1, box: BOX, focus: C }), radius: Infinity }; // prettier-ignore
/** Water face on: the bonds in the screen plane, the H atoms below the O. */
const WATER = snap(
  [
    ['O', 0, 0, 0, -0.8],
    ['H', 96 * Math.sin(half), 96 * Math.cos(half), 0, 0.4],
    ['H', -96 * Math.sin(half), 96 * Math.cos(half), 0, 0.4],
  ],
  [
    [1, 2],
    [1, 3],
  ],
);
const N2 = snap(
  [
    ['N', -55, 0, 0, 0],
    ['N', 55, 0, 0, 0],
  ],
  [[1, 2]],
);
/** Labels of atom `id`, counted. @param {any[]} lobes @param {number} id */
const tally = (lobes, id) => {
  /** @type {Record<string, number>} */
  const t = {};
  for (const e of lobes) if (e.atomId === id) t[e.label] = (t[e.label] ?? 0) + 1;
  return t;
};

test('H₂O: 2 σ O–H and 2 lone pairs on the O, a 1s on each H', () => {
  for (const shapes of [false, true]) {
    const r = buildLobeInstances(WATER, view, { shapes });
    const lobes = lobeEntries(r.lobeList);
    assert.equal(lobes.length, r.lobes, `every lobe drawn is listed (${shapes ? 'Canvas' : 'WebGPU'})`); // prettier-ignore
    assert.deepEqual(tally(lobes, 1), { 'σ O–H': 2, 'lone pair': 2 });
    assert.deepEqual([tally(lobes, 2), tally(lobes, 3)], [{ '1s': 1 }, { '1s': 1 }]);
    const O = lobes.filter((e) => e.atomId === 1);
    const [cx, cy] = [O[0].nx, O[0].ny];
    assert.ok(
      Math.abs(cx - 300) < 1e-6 && Math.abs(cy - 300) < 1e-6 && O[0].k === 1,
      'the nucleus',
    );
    const sig = O.filter((e) => e.kind === 'sigma');
    assert.deepEqual(sig.map((e) => e.partnerId).sort(), [2, 3], 'each σ names its H');
    for (const e of sig) {
      const h = e.partnerId === 2 ? [Math.sin(half), Math.cos(half)] : [-Math.sin(half), Math.cos(half)]; // prettier-ignore
      const [dx, dy] = [e.x - cx, e.y - cy];
      assert.ok(
        (dx * h[0] + dy * h[1]) / Math.hypot(dx, dy) > 0.95,
        'the σ anchor lies toward its H',
      );
      assert.ok(!e.centred && !e.nodal && Math.abs(e.dz) < 1, 'in the screen plane');
    }
    for (const e of O.filter((x) => x.kind === 'lone')) {
      assert.ok(e.y < cy - 5, 'a lone pair points away from the H atoms (up on screen)');
      assert.ok(Math.abs(e.dz) > 5, 'and out of the bond plane');
    }
    const H = lobes.filter((e) => e.atomId === 2)[0];
    assert.ok(
      H.centred && H.kind === 'orbital' && H.x < H.nx && H.y < H.ny,
      'the 1s anchors up-left',
    );
  }
});

test('N₂: each N has a σ N–N, 2 π and a lone pair; the π lobes have a nodal plane', () => {
  const lobes = lobeEntries(buildLobeInstances(N2, view, { shapes: false }).lobeList);
  for (const id of [1, 2]) assert.deepEqual(tally(lobes, id), { 'σ N–N': 1, π: 2, 'lone pair': 1 });
  const pi = lobes.filter((e) => e.kind === 'pi');
  assert.ok(pi.length === 4 && pi.every((e) => e.nodal), 'π: p orbitals');
  const left = lobes.find((e) => e.atomId === 1 && e.kind === 'sigma');
  assert.ok(left && left.x > left.nx + 5, 'the left N’s σ lobe points right, at its partner');
  const lone = lobes.find((e) => e.atomId === 1 && e.kind === 'lone');
  assert.ok(lone && lone.x < lone.nx - 5, 'its lone pair points away');
});

test('kinds and labels; the published list is what the overlay reads', () => {
  assert.deepEqual(
    ['sigma0', 'lone2', 'radical3', 'pi4', '2px', '3s', '3dxy', 'shell'].map(lobeKind),
    ['sigma', 'lone', 'radical', 'pi', 'orbital', 'orbital', 'orbital', 'shell'],
  );
  assert.deepEqual(
    [lobeText('sigma', 'sigma0', 'C', 'H'), lobeText('orbital', '2py', 'O', ''), lobeText('shell', 'shell', 'Na', '')], // prettier-ignore
    ['σ C–H', '2p', 'closed shell'],
  );
  assert.deepEqual([hasNodalPlane('orbital', '2pz'), hasNodalPlane('orbital', '2s'), hasNodalPlane('lone', 'lone2')], [true, false, false]); // prettier-ignore
  const r = buildLobeInstances(N2, view, { shapes: false });
  publishLobes(r.lobeList);
  assert.equal(drawnLobes().length, 8);
  assert.equal(drawnLobes(2).length, 4);
  publishLobes(null);
  assert.deepEqual(drawnLobes(), [], 'Density_Mode draws no lobes');
});
