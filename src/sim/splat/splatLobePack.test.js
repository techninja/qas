/**
 * Packed lobe Gaussians and the lobe surface (canvas-first-ui task 23.1;
 * design §24): each part record holds the offset and count of its own run
 * of packed Gaussians, the runs tile the buffer, the run's column peaks at
 * the record's n₀ and stays within the record's quad (≤ EDGE_N at its edge),
 * the total is capped, and `lobeColumn`'s gradient is the column's; the
 * pseudo-normal points to the viewer at the peak and outward in the screen
 * plane on the silhouette, and the key light brightens the side facing it.
 * **Validates: Requirements 31.1, 31.2, 31.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLobeInstances, LOBE_FLOATS } from '#sim/splat/splatLobes.js';
import { EDGE_N, LOBE_GAUSS_FLOATS, lobeColumn, packSet } from '#sim/splat/splatLobePack.js';
import { newSet, pushSet } from '#sim/splat/splatLobeGauss.js';
import { LOBE_LIGHT, lobeNormal, lobeShade, shadeWeight } from '#sim/splat/splatLobeShade.js';
import { LOBE_STYLE } from '#sim/splat/splatLobeStyle.js';
import { viewTransform } from '#sim/renderTransform.js';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

const C = [1000, 600, 0];
const half = (104.5 / 2) * (Math.PI / 180);
/** A Snapshot of [symbol, dx, dy, dz, q] atoms about C and 1-based bonds. */
function snap(atoms, bonds) {
  const A = new Float64Array(atoms.length * ATOM_STRIDE);
  atoms.forEach(([s, x, y, z, q], k) =>
    A.set(
      [k + 1, EL_SYMBOLS.indexOf(s), 1, q, C[0] + x, C[1] + y, C[2] + z, 0, 0, 0, NaN],
      k * ATOM_STRIDE,
    ),
  );
  const B = new Float64Array(bonds.length * BOND_STRIDE);
  bonds.forEach(([a, b], i) => B.set([a, b, 459, 100, 2.2], i * BOND_STRIDE));
  return { nAtoms: atoms.length, atoms: A, nBonds: bonds.length, bonds: B };
}
const WATER = snap(
  [
    ['O', 0, 0, 0, -0.8],
    ['H', 96 * Math.cos(half), 96 * Math.sin(half), 30, 0.4],
    ['H', 96 * Math.cos(half), -96 * Math.sin(half), -30, 0.4],
  ],
  [
    [1, 2],
    [1, 3],
  ],
);
const N2 = snap(
  [
    ['N', -55, 0, 0, 0],
    ['N', 55, 0, 20, 0],
  ],
  [[1, 2]],
);
const view = {
  xf: viewTransform({ width: 600, height: 600 }, { ppm: 1, box: [2000, 1200, 600], focus: C }),
  radius: Infinity,
};
/** Screen point (u, v ∈ [−1, 1]) of record `o`'s quad. */
const quadAt = (d, o, u, v) => [
  d[o + 20] + d[o + 22] * u + d[o + 24] * v,
  d[o + 21] + d[o + 23] * u + d[o + 25] * v,
];

test('each part holds its own run of packed Gaussians: offsets tile the buffer, n peaks at n₀ inside its quad', () => {
  for (const s of [WATER, N2]) {
    const r = buildLobeInstances(s, view);
    let next = 0;
    for (let o = 0; o < r.count * LOBE_FLOATS; o += LOBE_FLOATS) {
      const [off, cnt, n0] = [r.data[o + 16], r.data[o + 17], r.data[o + 6]];
      assert.equal(off, next, 'runs are contiguous, in record order');
      assert.ok(Number.isInteger(cnt) && cnt >= 1 && cnt <= 32, `count ${cnt}`);
      next += cnt;
      let top = 0,
        edge = 0;
      for (let u = -1; u <= 1; u += 0.025)
        for (let v = -1; v <= 1; v += 0.025)
          top = Math.max(top, lobeColumn(r.gauss, off, cnt, ...quadAt(r.data, o, u, v)).n);
      for (let k = -1; k <= 1; k += 0.01)
        for (const [u, v] of [
          [k, -1],
          [k, 1],
          [-1, k],
          [1, k],
        ])
          // prettier-ignore
          edge = Math.max(edge, lobeColumn(r.gauss, off, cnt, ...quadAt(r.data, o, u, v)).n);
      assert.ok(
        Math.abs(top - n0) < 0.02 * n0 + 1e-3,
        `part ${o / LOBE_FLOATS}: peak ${top} vs n₀ ${n0}`,
      );
      assert.ok(edge <= EDGE_N, `part ${o / LOBE_FLOATS}: ${edge.toFixed(3)} at its quad's edge`);
    }
    assert.equal(next, r.gaussCount, 'the runs fill the packed buffer');
    assert.ok(r.gauss.length >= r.gaussCount * LOBE_GAUSS_FLOATS);
  }
});

test('the total of packed Gaussians is capped, with one warning; the buffers are reused', () => {
  const warn = console.warn;
  const said = [];
  console.warn = (m) => said.push(m);
  try {
    const scratch = {};
    const full = buildLobeInstances(WATER, view);
    const capped = buildLobeInstances(WATER, view, { maxGaussians: 40 }, scratch);
    assert.ok(capped.gaussCount <= 40 && capped.count < full.count, `${capped.gaussCount}`);
    const again = buildLobeInstances(WATER, view, { maxGaussians: 40 }, scratch);
    assert.equal(said.length, 1, 'logged once');
    assert.ok(again.data === capped.data && again.gauss === capped.gauss, 'no new buffers');
  } finally {
    console.warn = warn;
  }
});

test('packSet bounds its quad where the left-out n is EDGE_N; lobeColumn’s gradient is the column’s', () => {
  const s = newSet();
  pushSet(s, 50, 40, 100, 0, 25, 2, 1, 0); // σ 10 × 5 px, column peak 2
  const g = new Float32Array(LOBE_GAUSS_FLOATS);
  const q = new Float32Array(6);
  packSet(s, 0.5, g, 0, 1, 0, 50, 40, q, 0);
  const r = Math.sqrt(2 * Math.log(1 / EDGE_N));
  assert.ok(Math.abs(Math.hypot(q[2], q[3]) - (10 * r + 1)) < 1e-4);
  assert.ok(Math.abs(Math.hypot(q[4], q[5]) - (5 * r + 1)) < 1e-4);
  assert.deepEqual([q[0], q[1]], [50, 40]);
  assert.ok(Math.abs(lobeColumn(g, 0, 1, 50, 40).n - 1) < 1e-6, 'scaled to n = 1 at its peak');
  const c = lobeColumn(g, 0, 1, 57, 43);
  const h = 1e-3;
  const fx = (lobeColumn(g, 0, 1, 57 + h, 43).n - lobeColumn(g, 0, 1, 57 - h, 43).n) / (2 * h);
  const fy = (lobeColumn(g, 0, 1, 57, 43 + h).n - lobeColumn(g, 0, 1, 57, 43 - h).n) / (2 * h);
  assert.ok(Math.abs(c.gx - fx) < 1e-5 && Math.abs(c.gy - fy) < 1e-5);
});

test('the pseudo-normal faces the viewer at the peak and points outward on the silhouette', () => {
  assert.deepEqual(lobeNormal(0, 0, 1, 20).map(Math.abs), [0, 0, 1]);
  const edge = lobeNormal(-0.02, 0, LOBE_STYLE.iso, 20); // n falls toward +x
  assert.ok(
    Math.abs(edge[0] - 1) < 1e-9 && Math.abs(edge[2]) < 1e-9,
    'in the screen plane, outward',
  );
  // On a real lobe (an H 1s): around its iso circle N leans outward, more so toward the rim.
  const r = buildLobeInstances(snap([['H', 0, 0, 0, 0]], []), view);
  const [off, cnt, h] = [r.data[16], r.data[17], r.data[18]];
  for (let a = 0; a < 2 * Math.PI; a += Math.PI / 6) {
    const [ux, uy] = [Math.cos(a), Math.sin(a)];
    let prev = 1;
    for (let d = 2; d < 80; d += 2) {
      const c = lobeColumn(r.gauss, off, cnt, 300 + d * ux, 300 + d * uy);
      if (c.n < LOBE_STYLE.iso) break;
      const N = lobeNormal(c.gx, c.gy, c.n, h);
      assert.ok(N[0] * ux + N[1] * uy > 0, `outward at ${d} px`);
      assert.ok(N[2] <= prev + 1e-9, 'tilting further outward toward the rim');
      prev = N[2];
    }
    assert.ok(prev < 0.5, `nearly in the screen plane at the iso line: N.z ${prev.toFixed(2)}`);
  }
});

test('the key light brightens the side facing it; the blend weight favours the larger n', () => {
  const k = LOBE_LIGHT.key;
  const side = Math.hypot(k[0], k[1]);
  const lit = lobeShade([k[0] / side, k[1] / side, 0]);
  const dark = lobeShade([-k[0] / side, -k[1] / side, 0]);
  assert.ok(lit.shade > dark.shade + 0.3, `${lit.shade} vs ${dark.shade}`);
  assert.equal(dark.shade, LOBE_LIGHT.ambient, 'the far side keeps the ambient floor');
  assert.ok(lit.glint > 0 && lobeShade([0, 0, 1]).glint === 0, 'the rim light only toward the rim');
  assert.equal(lobeShade([0, 0, 1], 0).shade, LOBE_LIGHT.haloShade, 'flat in the halo');
  assert.ok(Math.abs(shadeWeight(0.6) / shadeWeight(0.5) - 4) < 1e-9);
});
