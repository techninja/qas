/**
 * Orbital sampling (canvas-first-ui task 15.1, Req 21.1): the seeded PRNG is
 * deterministic, the H 1s radial distribution peaks at 1 a₀ with mean
 * 1.5 a₀, a p lobe follows |Y|² ∝ cos²θ, and Hund's rule fills the orbitals.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashSeed,
  occupancy,
  rng,
  sampleDirection,
  sampleRadius,
} from '#sim/splat/orbitalSampling.js';

const N = 40000;

test('the PRNG is deterministic per seed', () => {
  const a = rng(hashSeed('atom|8|0|o|256')),
    b = rng(hashSeed('atom|8|0|o|256')),
    c = rng(hashSeed('atom|8|0|s|256'));
  const take = (/** @type {() => number} */ r) => Array.from({ length: 8 }, r);
  const [xa, xb, xc] = [take(a), take(b), take(c)];
  assert.deepEqual(xa, xb);
  assert.notDeepEqual(xa, xc);
  assert.ok(xa.every((v) => v >= 0 && v < 1));
});

test('H 1s radii: mean 1.5 a₀ and the histogram peak near 1 a₀', () => {
  const rand = rng(1);
  const r = Array.from({ length: N }, () => sampleRadius(rand, 1, 1));
  const mean = r.reduce((t, v) => t + v, 0) / N;
  assert.ok(Math.abs(mean - 1.5) < 0.02, `⟨r⟩ = ${mean}`);
  // r² e^(−2r) has variance 3/4, so the sample mean is within ~0.004 a₀.
  const bins = new Array(40).fill(0);
  for (const v of r) if (v < 4) bins[Math.floor(v / 0.1)]++;
  const peak = (bins.indexOf(Math.max(...bins)) + 0.5) * 0.1;
  assert.ok(Math.abs(peak - 1) <= 0.15, `peak bin at ${peak} a₀`);
});

test('a Slater 2p radius has the analytic mean n*(2n*+1)/(2 Z_eff)', () => {
  const rand = rng(2);
  const zeff = 4.55; // O 2p
  const mean =
    Array.from({ length: N }, () => sampleRadius(rand, 2, zeff)).reduce((t, v) => t + v) / N;
  assert.ok(Math.abs(mean - 10 / (2 * zeff)) < 0.01, `⟨r⟩ = ${mean}`);
});

test('a p_z lobe follows cos²θ: ⟨z²⟩ = 3/5, ⟨x²⟩ = ⟨y²⟩ = 1/5', () => {
  const rand = rng(3);
  let [x2, y2, z2] = [0, 0, 0];
  const bins = new Array(10).fill(0);
  for (let i = 0; i < N; i++) {
    const [x, y, z] = sampleDirection(rand, 'pz');
    [x2, y2, z2] = [x2 + x * x, y2 + y * y, z2 + z * z];
    bins[Math.min(9, Math.floor((z + 1) * 5))]++;
  }
  for (const [got, want] of [
    [z2 / N, 0.6],
    [x2 / N, 0.2],
    [y2 / N, 0.2],
  ])
    assert.ok(Math.abs(got - want) < 0.01, `${got} ≉ ${want}`);
  // cos θ has the density (3/2) cos²θ on [−1, 1]: per bin of width 0.2, (c₁³ − c₀³)/2.
  bins.forEach((k, i) => {
    const [c0, c1] = [-1 + 0.2 * i, -0.8 + 0.2 * i];
    const want = ((c1 ** 3 - c0 ** 3) / 2) * N;
    assert.ok(Math.abs(k - want) < 4 * Math.sqrt(want) + 10, `bin ${i}: ${k} vs ${want}`);
  });
});

test("Hund's rule: singles first on z, x, y; pairs from y back to z", () => {
  const occ = (/** @type {number} */ l, /** @type {number} */ e) =>
    Object.fromEntries(occupancy(l, e).map((o) => [o.form, o.e]));
  assert.deepEqual(occ(0, 2), { s: 2 });
  assert.deepEqual(occ(1, 2), { pz: 1, px: 1 });
  assert.deepEqual(occ(1, 3), { pz: 1, px: 1, py: 1 });
  assert.deepEqual(occ(1, 4), { pz: 1, px: 1, py: 2 });
  assert.deepEqual(occ(1, 5), { pz: 1, px: 2, py: 2 });
  assert.deepEqual(occ(2, 6), { dz2: 1, dxz: 1, dyz: 1, dxy: 1, dx2y2: 2 });
});
