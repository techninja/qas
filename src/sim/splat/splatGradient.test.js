/**
 * Canvas fallback opacity profiles (canvas-first-ui tasks 21.2 and 21.4,
 * Req 30.11, 30.21): an atom's radial Gaussians, signed weights included,
 * merge into one non-negative profile sampled from their exact sum; the
 * lobes stay separate, positive ellipses; a Density_Mode bond term draws its
 * tone-mapped increment over the atoms. The tone map is the per-atom display
 * mapping of task 23.2 (splatDisplay.js), on the renderer's display records.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATOM_STRIDE } from '#sim/simProtocolLayout.js';
import { viewTransform } from '#sim/renderTransform.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { INST_FLOATS, buildInstances } from '#sim/splat/splatInstances.js';
import {
  ELLIPSE_GAIN,
  FADE,
  RADIAL_STOPS,
  atomPlan,
  ellipseProfile,
} from '#sim/splat/splatGradient.js';
import { atomColumn, ellipseReach, mahalanobis2 } from '#sim/splat/splatGradient.js';
import { KERNEL_R, kernel } from '#sim/splat/splatShaders.js';
// The display mapping both paths draw (task 23.2): opacity of a column over its own peak.
import { silhouette as toneAlpha } from '#sim/splat/splatDisplay.js';

/** One neutral atom of `symbol` at the canvas centre, packed in `mode` as the renderer does. */
function one(symbol, mode) {
  const a = new Float64Array(ATOM_STRIDE);
  a.set([1, EL_SYMBOLS.indexOf(symbol), 1, 0, 1000, 600, 0, 0, 0, 0, NaN]);
  const xf = viewTransform(
    { width: 1000, height: 600 },
    { ppm: 1, box: [2000, 1200, 600], focus: [1000, 600, 0] },
  );
  return buildInstances(
    { nAtoms: 1, atoms: a, nBonds: 0, bonds: new Float64Array(0) },
    { xf, radius: Infinity },
    { mode, display: true },
  );
}

test('Density_Mode Cl: one radial profile, the tone map of the exact signed sum', () => {
  const { data, count } = one('Cl', 'density');
  const amps = Array.from({ length: count }, (_, i) => data[i * INST_FLOATS + 6]);
  assert.ok(
    amps.some((a) => a < 0),
    'signed weights',
  );
  const plan = atomPlan(data, 0, count);
  assert.equal(plan.ellipses.length, 0);
  const r = /** @type {NonNullable<typeof plan.radial>} */ (plan.radial);
  assert.equal(r.alphas.length, RADIAL_STOPS);
  r.alphas.forEach((a, s) => {
    const rho = (r.reach * s) / (RADIAL_STOPS - 1);
    let D = 0;
    for (let i = 0; i < count; i++) {
      const sig = Math.hypot(data[i * INST_FLOATS + 2], data[i * INST_FLOATS + 3]);
      D += amps[i] * kernel((rho / sig) ** 2);
    }
    assert.ok(Math.abs(a - toneAlpha(D)) < 1e-6 && a >= 0, `stop ${s}: ${a} vs T(${D})`);
  });
  assert.ok(r.alphas[RADIAL_STOPS - 1] < FADE, 'fades out at its reach');
  const sigmas = amps.map((_, i) =>
    Math.hypot(data[i * INST_FLOATS + 2], data[i * INST_FLOATS + 3]),
  );
  assert.ok(r.reach <= KERNEL_R * Math.max(...sigmas), 'within the widest Gaussian');
});

test('Density_Mode bond term: drawn as its increment over the atoms, T(B + D) − T(B)', () => {
  const a = new Float64Array(2 * ATOM_STRIDE);
  a.set([1, EL_SYMBOLS.indexOf('N'), 1, 0, 1000, 600, 0, 0, 0, 0, NaN]);
  a.set([2, EL_SYMBOLS.indexOf('N'), 1, 0, 1110, 600, 0, 0, 0, 0, NaN], ATOM_STRIDE);
  const xf = viewTransform(
    { width: 1000, height: 600 },
    { ppm: 1, box: [2000, 1200, 600], focus: [1000, 600, 0] },
  );
  const snap = { nAtoms: 2, atoms: a, nBonds: 1, bonds: Float64Array.of(1, 2, 900, 110, 2) };
  const opts = { mode: 'density', display: true };
  const { data, count } = buildInstances(snap, { xf, radius: Infinity }, opts);
  const kinds = Array.from({ length: count }, (_, i) => data[i * INST_FLOATS + 11]);
  const i = kinds.indexOf(3);
  assert.equal(kinds.filter((k) => k === 3).length, 1, 'N≡N: one bond term, last');
  assert.equal(i, count - 1);
  const b = i * INST_FLOATS;
  const plan = atomPlan(data, i, count, count);
  const r = /** @type {NonNullable<typeof plan.radial>} */ (plan.radial);
  const B = atomColumn(data, count, data[b], data[b + 1]);
  const D = data[b + 6] * kernel(0);
  assert.ok(B > D, 'the atoms already fill the bond midpoint');
  assert.ok(Math.abs(r.alphas[0] - (toneAlpha(B + D) - toneAlpha(B))) < 1e-9, 'centre increment');
  assert.ok(r.alphas[0] < 0.25 * toneAlpha(D), `mild: ${r.alphas[0]} vs alone ${toneAlpha(D)}`);
  const n1 = Array.from({ length: count }, (_, k) => data[k * INST_FLOATS + 7]).indexOf(2);
  const own = atomPlan(data, 0, n1, count).radial;
  let D1 = 0;
  for (let k = 0; k < n1; k++) D1 += data[k * INST_FLOATS + 6] * kernel(0);
  assert.ok(Math.abs((own?.alphas[0] ?? -1) - toneAlpha(D1)) < 1e-9, 'an atom: its own tone map');
});

test('Orbitals_Mode O: the 2s shell radial, the 2p lobes positive ellipses, centre opacity as WebGPU', () => {
  const { data, count } = one('O', 'orbitals');
  const plan = atomPlan(data, 0, count);
  assert.ok(plan.radial && plan.ellipses.length > 0);
  assert.ok(plan.ellipses.every((e) => e.peak > 0));
  const at = (/** @type {number} */ b) => kernel(mahalanobis2(data, b, 500, 300));
  let D0 = 0;
  for (let i = 0; i < count; i++) D0 += data[i * INST_FLOATS + 6] * at(i * INST_FLOATS);
  const lobes = plan.ellipses.reduce((t, e) => t + e.peak * at(e.at), 0);
  const centre = (plan.radial?.alphas[0] ?? 0) + lobes;
  assert.ok(Math.abs(centre - toneAlpha(D0)) < 1e-6, `centre ${centre} vs ${toneAlpha(D0)}`);
  // The canvas draws an ellipse at globalAlpha = peak·ELLIPSE_GAIN times its sprite profile.
  for (const r of [0, 0.7, 1.9, 2.6, KERNEL_R])
    assert.ok(
      Math.abs(0.5 * ELLIPSE_GAIN * ellipseProfile(r / KERNEL_R) - 0.5 * kernel(r * r)) < 1e-12,
    );
  assert.equal(ellipseProfile(0), 1);
  for (const peak of [0.9, 0.05, 0.004]) {
    const r = ellipseReach(peak);
    assert.ok(Math.abs(peak * kernel(r * r) - FADE) < 1e-9 || r === KERNEL_R, `reach of ${peak}`);
  }
  assert.equal(ellipseReach(FADE / 2), 0, 'too faint to draw');
});
