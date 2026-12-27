/**
 * 3D Gaussian → screen ellipse projection of the Splat_Renderer
 * (canvas-first-ui task 21.2, Req 30.7, 30.8): Σ' = J·W·Σ·Wᵀ·Jᵀ under the
 * shared Camera transform, the column-density amplitude, and the signed,
 * order-independent accumulation of differences of Gaussians.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewTransform, worldToScreen } from '#sim/renderTransform.js';
import { axisRotation, matMul, mixtureAt, prepareMixture } from '#sim/splat/orbitalMixture.js';
import { densityFit } from '#sim/splat/orbitalFitLookup.js';
import { INST_FLOATS, columnPeak, ellipseAxes, jacobianAt } from '#sim/splat/splatProject.js';
import { projectCov, projectGaussian, writeRecord } from '#sim/splat/splatProject.js';
import { KERNEL_R, kernel } from '#sim/splat/splatShaders.js';
import { mahalanobis2 } from '#sim/splat/splatGradient.js';

const BOX = [2000, 1200, 600];
const CANVAS = { width: 1000, height: 600 };
const xfOf = (persp = false, cam = {}) =>
  viewTransform(CANVAS, { ppm: 0.5, box: BOX, focus: [1000, 600, 0], persp }, cam);
/** Upper triangle of R·diag(s²)·Rᵀ. @param {number[]} R @param {number[]} s */
const covOf = (R, s) => {
  const M = matMul(matMul(R, [s[0] ** 2, 0, 0, 0, s[1] ** 2, 0, 0, 0, s[2] ** 2]), [
    R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8],
  ]); // prettier-ignore
  return [M[0], M[1], M[2], M[4], M[5], M[8]];
};
/** One record of weight `w` at mean `m`, covariance `c`. */
function record(xf, m, c, w, extra = 0) {
  const p = projectGaussian(xf, m, c, extra);
  const d = new Float32Array(INST_FLOATS);
  writeRecord(d, 0, p, columnPeak(w, p), 1, [1, 1, 1], 1);
  return { p, d: Float64Array.from(d) };
}
/** Simpson's rule of f over [a, b] with n (even) intervals. */
function simpson(f, a, b, n = 2000) {
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return (s * h) / 3;
}
/** World x, y (pm) drawn at screen (u, v) in the orthographic view. */
const worldAt = (xf, u, v) => [
  xf.focus[0] + xf.panX + (u - xf.cx) / (xf.ppm * xf.zoom),
  xf.focus[1] + xf.panY + (v - xf.cy) / (xf.ppm * xf.zoom),
];
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('an isotropic Gaussian projects to a circle of σ·K·s, sheared off-axis in perspective', () => {
  const ortho = xfOf(false, { zoom: 3 });
  const p = projectGaussian(ortho, [1100, 500, 200], [900, 0, 0, 900, 0, 900]);
  const sigma = 30 * 0.5 * 3;
  const ax = ellipseAxes(p.xx, p.xy, p.yy);
  near(Math.hypot(ax[0], ax[1]), sigma, 1e-9, 'σ₁');
  near(Math.hypot(ax[2], ax[3]), sigma, 1e-9, 'σ₂');
  near(p.xy, 0, 1e-9, 'round');
  const persp = xfOf(true, { zoom: 3 });
  const onAxis = projectGaussian(persp, [1000, 600, 200], [900, 0, 0, 900, 0, 900]);
  const s = worldToScreen(persp, 1000, 600, 200)[2];
  near(Math.sqrt(onAxis.xx), sigma * s, 1e-9, 'on the view axis: σ·K·s(z)');
  near(onAxis.xx, onAxis.yy, 1e-9, 'round on the axis');
  const j = jacobianAt(persp, 1300, 400, 200);
  const off = projectGaussian(persp, [1300, 400, 200], [900, 0, 0, 900, 0, 900]);
  const [l1, l2] = ((a) => [a[0] ** 2 + a[1] ** 2, a[2] ** 2 + a[3] ** 2])(
    ellipseAxes(off.xx, off.xy, off.yy),
  );
  near(l1, (j.k * 30) ** 2 * (1 + j.tx ** 2 + j.ty ** 2), 1e-6, 'stretched along the shear');
  near(l2, (j.k * 30) ** 2, 1e-6, 'σ·K·s across it');
});

test('J is the derivative of worldToScreen at the mean (perspective, zoom, pan)', () => {
  const xf = xfOf(true, { zoom: 2.5, panX: 140, panY: -60 });
  const m = [1320, 470, 160];
  const j = jacobianAt(xf, m[0], m[1], m[2]);
  const J = [
    [1, 0, j.tx],
    [0, 1, j.ty],
  ].map((r) => r.map((v) => v * j.k));
  const h = 1e-3;
  for (let c = 0; c < 3; c++) {
    const [a, b] = [-h, h].map((d) => worldToScreen(xf, ...m.map((v, i) => v + (i === c ? d : 0))));
    near((b[0] - a[0]) / (2 * h), J[0][c], 1e-6, `∂u/∂x${c}`);
    near((b[1] - a[1]) / (2 * h), J[1][c], 1e-6, `∂v/∂x${c}`);
  }
  const [sx, sy] = worldToScreen(xf, m[0], m[1], m[2]);
  near(j.sx, sx, 1e-9, 'centre x');
  near(j.sy, sy, 1e-9, 'centre y');
  const o = jacobianAt(xfOf(false, { zoom: 2 }), 1500, 100, -250);
  assert.ok(o.k === 1 && o.tx === 0 && o.ty === 0, 'orthographic: J = K·[I | 0], constant');
});

test('a rotated ellipsoid projects to its brute-force column integral', () => {
  const xf = xfOf(false, { zoom: 2, panX: 20 });
  const R = matMul(axisRotation('x', 30), axisRotation('z', 50));
  const mean = [1050, 580, 40];
  const c = covOf(R, [60, 25, 10]);
  const w = 1.7;
  const { p, d } = record(xf, mean, c, w);
  const rho = prepareMixture([w, ...mean, ...c, 1]);
  const peak = columnPeak(w, p); // electrons per pm² at the centre
  for (const [du, dv] of [
    [0, 0],
    [30, 0],
    [0, -45],
    [-60, 25],
    [80, 70],
    [-20, -110],
  ]) {
    const [u, v] = [p.sx + du, p.sy + dv];
    const [x, y] = worldAt(xf, u, v);
    const column = simpson((z) => mixtureAt(rho, x, y, z), -400, 480);
    const model = peak * Math.exp(-0.5 * mahalanobis2(d, 0, u, v));
    near(model, column, 1e-6 * peak, `column at (${du}, ${dv}) px`);
  }
});

test('the amplitude conserves the integrated column density, with or without added variance', () => {
  const xf = xfOf(true, { zoom: 2 });
  const R = matMul(axisRotation('y', -35), axisRotation('x', 70));
  const mean = [1180, 520, 120];
  const c = covOf(R, [40, 18, 9]);
  for (const extra of [0, 150]) {
    const { p, d } = record(xf, mean, c, 2.5, extra);
    const reach = KERNEL_R * Math.sqrt(Math.max(p.xx, p.yy)) + 2;
    let sum = 0;
    for (let v = Math.floor(p.sy - reach); v <= p.sy + reach; v += 0.5)
      for (let u = Math.floor(p.sx - reach); u <= p.sx + reach; u += 0.5)
        sum += 0.25 * d[6] * kernel(mahalanobis2(d, 0, u + 0.25, v + 0.25));
    near(sum / (p.k * p.k), 2.5, 2.5e-3, `electrons drawn, extra ${extra} px²`);
  }
});

test('a signed difference of Gaussians sums to the true column profile along a 1D cut', () => {
  const xf = xfOf(false, { zoom: 2 });
  const g = /** @type {number[]} */ (densityFit('Cl'));
  assert.ok(
    g.some((v, i) => i % 11 === 0 && v < 0),
    'Cl has negative weights',
  );
  const centre = [1000, 600, 0];
  const recs = [];
  for (let o = 0; o < g.length; o += 11) {
    const m = [centre[0] + g[o + 1], centre[1] + g[o + 2], centre[2] + g[o + 3]];
    recs.push(record(xf, m, g.slice(o + 4, o + 10), g[o]));
  }
  const rho = prepareMixture(
    g.map((v, i) => (i % 11 >= 1 && i % 11 <= 3 ? v + centre[(i % 11) - 1] : v)),
  );
  const at = (/** @type {number} */ u, /** @type {(r2: number) => number} */ f, order = recs) =>
    order.reduce((t, r) => t + r.d[6] * f(mahalanobis2(r.d, 0, u, xf.cy)), 0);
  const gauss = (/** @type {number} */ r2) => Math.exp(-0.5 * r2);
  const cut = Array.from({ length: 51 }, (_, i) => xf.cx - 300 + 12 * i);
  const peak = Math.max(...cut.map((u) => at(u, gauss))); // the hollow shell peaks off-centre
  let lowest = Infinity;
  for (const u of cut) {
    const [x, y] = worldAt(xf, u, xf.cy);
    const column = simpson((z) => mixtureAt(rho, x, y, z), -500, 500);
    near(at(u, gauss), column, 1e-6 * peak, `exact kernel at ${u - xf.cx} px`);
    const windowed = at(u, kernel);
    near(windowed, column, 0.06 * peak, `windowed kernel at ${u - xf.cx} px`);
    near(at(u, kernel, [...recs].reverse()), windowed, 1e-12 * peak, 'any order');
    lowest = Math.min(lowest, windowed);
  }
  assert.ok(lowest > -1e-3 * peak, `summed profile ≥ 0 (lowest ${lowest / peak} of the peak)`);
  const one = recs.find((r) => r.d[6] < 0);
  assert.ok(one && at(xf.cx, kernel, [one]) < -0.5 * peak, 'a single Gaussian alone is negative');
});

test('projectCov adds the extra variance to the diagonal only', () => {
  const j = { sx: 0, sy: 0, k: 2, tx: 0.1, ty: -0.2 };
  const c = [400, 30, -20, 300, 15, 100];
  const a = projectCov(c, j, 0),
    b = projectCov(c, j, 9);
  assert.deepEqual([b.xx - a.xx, b.xy - a.xy, b.yy - a.yy], [9, 0, 9]);
});
