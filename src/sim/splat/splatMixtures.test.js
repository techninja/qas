/**
 * Per-atom Gaussian mixtures of the Splat_Renderer (canvas-first-ui task
 * 21.2, Req 30.9, 30.10): the cached atom-frame mixtures of each Cloud_Mode
 * and charge state, the partial-charge split, and the frame transform the
 * renderer applies each frame (mean P + R·μ, covariance R·Σ·Rᵀ) against
 * `transformMixture`. The hybrid lobes of bonded atoms (task 21.3) are
 * tested in splatOrbitals.test.js.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { densityFit } from '#sim/splat/orbitalFitLookup.js';
import { GAUSS_STRIDE, mixtureAt, mixtureWeight } from '#sim/splat/orbitalMixture.js';
import { prepareMixture, transformMixture } from '#sim/splat/orbitalMixture.js';
import { atomFrame, frameMatrix, toWorld } from '#sim/splat/splatFrame.js';
import { buildAtomMixture, shellDensity, stateMixture } from '#sim/splat/splatMixtures.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
/** Electron-weighted ⟨r²⟩ (pm²) of a mixture. @param {ArrayLike<number>} g */
const r2 = (g) => {
  let t = 0;
  for (let o = 0; o < g.length; o += GAUSS_STRIDE)
    t += g[o] * (g[o + 1] ** 2 + g[o + 2] ** 2 + g[o + 3] ** 2 + g[o + 4] + g[o + 7] + g[o + 9]);
  return t / mixtureWeight(g);
};

test('Density_Mode: the neutral fit, and ions built the same way from the s shapes', () => {
  const o = stateMixture(8, 'O', 0, 'density');
  assert.deepEqual(Array.from(o.g), densityFit('O'), 'O⁰ is densityFit');
  assert.ok(
    o.radial.every((v) => v === 1),
    'concentric and isotropic',
  );
  for (const [Z, s] of [
    [8, 'O'],
    [17, 'Cl'],
    [1, 'H'],
    [11, 'Na'],
    [26, 'Fe'],
  ]) {
    const built = prepareMixture(shellDensity(/** @type {number} */ (Z), 0));
    const fit = prepareMixture(/** @type {number[]} */ (densityFit(/** @type {string} */ (s))));
    const radii = Array.from({ length: 61 }, (_, i) => 5 * i);
    const top = Math.max(...radii.map((r) => r * r * mixtureAt(fit, r, 0, 0)));
    for (const r of radii) {
      const [a, b] = [built, fit].map((p) => r * r * mixtureAt(p, r, 0, 0));
      near(a, b, 0.05 * top, `${s}: r²ρ at ${r} pm`);
    }
  }
  const [anion, ion] = [stateMixture(8, 'O', -1, 'density'), stateMixture(11, 'Na', 1, 'density')];
  near(anion.electrons, 7, 1e-9, 'O⁻ electrons');
  near(ion.electrons, 8, 1e-9, 'Na⁺ 2s² 2p⁶');
  assert.ok(r2(anion.g) > r2(o.g), 'O⁻ is larger than O');
  assert.ok(r2(ion.g) < r2(stateMixture(11, 'Na', 0, 'density').g), 'Na⁺ is smaller than Na');
  assert.equal(stateMixture(1, 'H', 1, 'density').n, 0, 'H⁺ draws nothing');
  assert.equal(stateMixture(8, 'O', 0, 'density'), o, 'cached');
});

test("Orbitals_Mode: the valence orbitals by Hund's rule, the s shell radial and the p lobes not", () => {
  const o = stateMixture(8, 'O', 0, 'orbitals');
  near(o.electrons, 6, 1e-3, 'O 2s² 2p⁴');
  const radial = Array.from(o.radial).filter(Boolean).length;
  assert.ok(radial > 0 && radial < o.n, `${radial} radial of ${o.n}`);
  for (let k = 0, at = 0; k < o.n; k++, at += GAUSS_STRIDE)
    if (o.g[at] < 0) assert.equal(o.radial[k], 1, 'negative weights only in radial Gaussians');
  assert.ok(stateMixture(1, 'H', 0, 'orbitals').radial.every(Boolean), 'H 1s');
  assert.equal(stateMixture(8, 'O', 0, 'nonsense'), stateMixture(8, 'O', 0, 'orbitals'));
});

test('the Canvas fallback merges each lobe per phase, keeping its electrons and moments', () => {
  const full = stateMixture(8, 'O', 0, 'orbitals');
  const compact = stateMixture(8, 'O', 0, 'orbitals', true);
  near(compact.electrons, full.electrons, 1e-9, 'electrons');
  const lobes = Array.from(compact.radial).filter((v) => !v).length;
  assert.equal(lobes, 3 * 2, 'two lobes per 2p orbital');
  /** Electron-weighted first and second moments about the nucleus. @param {ArrayLike<number>} g */
  const moments = (g) => {
    const t = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let o = 0; o < g.length; o += GAUSS_STRIDE) {
      const [w, x, y, z] = [g[o], g[o + 1], g[o + 2], g[o + 3]];
      [x, y, z, x * x + g[o + 4], y * y + g[o + 7], z * z + g[o + 9], x * y + g[o + 5], x * z + g[o + 6], y * z + g[o + 8]]
        .forEach((v, i) => (t[i] += w * v)); // prettier-ignore
    }
    return t;
  };
  const [a, b] = [moments(full.g), moments(compact.g)];
  a.forEach((v, i) => near(b[i], v, 1e-9 * Math.max(1, Math.abs(v)), `moment ${i}`));
  assert.equal(stateMixture(8, 'O', 0, 'density', true), stateMixture(8, 'O', 0, 'density'));
});

test('a partial charge draws its two charge states, weighted', () => {
  const frame = atomFrame([1, 0, 0]);
  const a = buildAtomMixture({ Z: 8, symbol: 'O', q: -0.8 }, 'density', frame);
  assert.equal(a.frame, frame);
  const drawn = a.parts.reduce((t, p) => t + p.w * p.mix.electrons, 0);
  near(drawn, 0.8 * 7 + 0.2 * 6, 1e-9, 'O at −0.8');
  const h = buildAtomMixture({ Z: 1, symbol: 'H', q: 0.4 }, 'density', frame);
  assert.equal(h.parts.length, 1, 'H⁺ is dropped');
  near(h.parts[0].w * h.parts[0].mix.electrons, 0.6, 1e-9, 'H at +0.4');
  assert.ok(a.extent > 100 && a.extent < 400, `extent ${a.extent} pm`);
});

test('the frame transform matches transformMixture: mean P + R·μ, covariance R·Σ·Rᵀ', () => {
  const frame = atomFrame([0.3, -0.5, 0.8], [0.9, 0.4, 0.1]);
  const R = frameMatrix(frame);
  const det =
    R[0] * (R[4] * R[8] - R[5] * R[7]) -
    R[1] * (R[3] * R[8] - R[5] * R[6]) +
    R[2] * (R[3] * R[7] - R[4] * R[6]);
  near(det, 1, 1e-12, 'a rotation');
  const z = [R[2], R[5], R[8]];
  const b = Math.hypot(0.3, -0.5, 0.8);
  [0.3, -0.5, 0.8].forEach((v, i) => near(z[i], v / b, 1e-12, 'z on the first bond'));
  const mix = stateMixture(8, 'O', 0, 'orbitals');
  const ref = transformMixture(mix.g, R);
  const P = [1200, 300, -40];
  const [m, c] = [
    [0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ];
  for (let o = 0; o < mix.g.length; o += GAUSS_STRIDE) {
    toWorld(R, mix.g, o, P, m, c);
    m.forEach((v, i) => near(v, P[i] + ref[o + 1 + i], 1e-9, 'mean'));
    c.forEach((v, i) => near(v, ref[o + 4 + i], 1e-9, 'covariance'));
  }
});
