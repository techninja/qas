/**
 * Lobe silhouettes from the full fitted mixture (canvas-first-ui task 23.1;
 * design §24 "Teardrop lobe silhouettes"): the CPU reference contour of a
 * fitted lobe's projected column at the iso level is the true lobe shape,
 * not the moment-matched ellipse. The fitted sp³ lobe (C, N, O, side on) is
 * asymmetric along its axis: the Slater 2s and 2p share r·e^(−ζr), so the s
 * share widens it about the nucleus, and the contour is 1.05–1.35× wider at
 * 25 % of its length than at 75 % (an ellipse gives 1), its area centroid in
 * its inner half. A p lobe is near-symmetric and leaves a gap at its node.
 * The Canvas fallback's silhouette (the contour, turned and scaled by the
 * record's shape fields) lies on the WebGPU path's iso line (the record's
 * packed column, splatLobePack.js `lobeColumn`).
 * **Validates: Requirements 31.1, 31.2, 31.5**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTOUR_RAYS, TILT_STEPS, contour, contourAt } from '#sim/splat/splatLobeContour.js';
import { shapeAt, shapeIndex } from '#sim/splat/splatLobeContour.js';
import { lobeMixture } from '#sim/splat/splatOrbitals.js';
import { buildLobeInstances, LOBE_FLOATS } from '#sim/splat/splatLobes.js';
import { lobeColumn } from '#sim/splat/splatLobePack.js';
import { LOBE_STYLE } from '#sim/splat/splatLobeStyle.js';
import { viewTransform } from '#sim/renderTransform.js';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

const SIDE = TILT_STEPS;
/** Width across the axis (y extent) of a closed polygon at x. @param {Float32Array} p @param {number} x */
function widthAt(p, x) {
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < CONTOUR_RAYS; i++) {
    const j = (i + 1) % CONTOUR_RAYS;
    const [x0, y0, x1, y1] = [p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1]];
    if ((x0 - x) * (x1 - x) > 0 || x0 === x1) continue;
    const y = y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    [lo, hi] = [Math.min(lo, y), Math.max(hi, y)];
  }
  return hi > lo ? hi - lo : 0;
}
/** The contour's extent along its axis (x) and its widths through it. @param {Float32Array} p */
function profile(p) {
  const xs = Array.from({ length: CONTOUR_RAYS }, (_, i) => p[2 * i]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const at = (/** @type {number} */ t) => widthAt(p, x0 + t * (x1 - x0));
  // The area centroid (shoelace) as a fraction of the length from the nucleus end.
  let [A, M] = [0, 0];
  for (let i = 0; i < CONTOUR_RAYS; i++) {
    const j = (i + 1) % CONTOUR_RAYS;
    const cr = p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1];
    [A, M] = [A + cr, M + cr * (p[2 * i] + p[2 * j])];
  }
  const centroid = (M / (3 * A) - x0) / (x1 - x0);
  return { x0, x1, ratio: at(0.25) / at(0.75), centroid };
}

test('the fitted sp³ lobe side on is asymmetric along its axis: wider toward the nucleus than far out', () => {
  for (const Z of [6, 7, 8]) {
    const i = shapeIndex(/** @type {any} */ (lobeMixture(Z, 0, 'sp3', false)), 'atom');
    assert.ok(i >= 0 && !shapeAt(i).radial);
    for (const level of [LOBE_STYLE.iso, 0.25]) {
      const p = /** @type {Float32Array} */ (contour(i, 0, SIDE, level));
      const { x0, x1, ratio, centroid } = profile(p);
      const msg = `Z ${Z} level ${level}: x ${x0.toFixed(1)}…${x1.toFixed(1)} pm, 25/75 % ${ratio.toFixed(3)}, centroid at ${centroid.toFixed(3)}`;
      assert.ok(x0 > 0 && x1 > 2 * x0, `${msg}: the lobe stands on +x, off the nucleus`);
      assert.ok(ratio >= 1.05 && ratio <= 1.35, `${msg}: not an ellipse (1)`);
      assert.ok(centroid > 0.4 && centroid < 0.49, `${msg}: its area in its inner half`);
    }
    // The − back lobe sits behind the nucleus, below the iso level.
    assert.equal(contour(i, 1, SIDE, LOBE_STYLE.iso), null);
    const back = contour(i, 1, SIDE, 0.12);
    assert.ok(back && Math.max(...back.filter((_, k) => k % 2 === 0)) < 0, 'the back lobe on −x');
  }
});

test('a p lobe is near-symmetric and leaves a gap at its nodal plane; end on it is round', () => {
  const i = shapeIndex(/** @type {any} */ (lobeMixture(6, 0, 'pz', false)), 'atom');
  const plus = /** @type {Float32Array} */ (contour(i, 0, SIDE, LOBE_STYLE.iso));
  const minus = /** @type {Float32Array} */ (contour(i, 1, SIDE, LOBE_STYLE.iso));
  const [a, b] = [profile(plus), profile(minus)];
  assert.ok(a.ratio > 0.92 && a.ratio < 1.12, `25/75 % ${a.ratio.toFixed(3)}`);
  assert.ok(a.x0 > 0.15 * shapeAt(i).rms && b.x1 < -0.15 * shapeAt(i).rms, 'a gap at the node');
  assert.ok(Math.abs(a.x0 + b.x1) < 1 && Math.abs(a.x1 + b.x0) < 1, 'the − lobe mirrors the +');
  const end = /** @type {Float32Array} */ (contour(i, 0, 0, LOBE_STYLE.iso));
  const r = Array.from({ length: CONTOUR_RAYS }, (_, k) => Math.hypot(end[2 * k], end[2 * k + 1]));
  assert.ok(Math.max(...r) / Math.min(...r) < 1.05, 'end on: a circle');
  // Between two tilt steps the contour is interpolated.
  const mid = new Float32Array(2 * CONTOUR_RAYS);
  assert.ok(contourAt(i, 0, (Math.PI / 2) * ((SIDE - 0.5) / SIDE), LOBE_STYLE.iso, mid));
  const [lo, hi] = [contour(i, 0, SIDE - 1, LOBE_STYLE.iso), plus];
  for (let k = 0; k < mid.length; k++)
    assert.ok(Math.abs(mid[k] - /** @type {any} */ (lo[k] + hi[k]) / 2) < 1e-4);
});

const C = [1000, 600, 0];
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
const t = 1 / Math.sqrt(3);
const CH4 = snap(
  [
    ['C', 0, 0, 0, 0],
    ...[
      [1, 1, 1],
      [1, -1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
    ].map(([x, y, z]) => ['H', 109 * t * x, 109 * t * y, 109 * t * z, 0]),
  ],
  [1, 2, 3, 4].map((k) => [1, k + 1]),
);

test('the Canvas silhouette lies on the WebGPU column’s iso line (CH₄ and a lone C, every tilt)', () => {
  const view = {
    xf: viewTransform({ width: 800, height: 800 }, { ppm: 2, box: [2000, 1200, 600], focus: C }),
    radius: Infinity,
  };
  const lone = snap([['C', 0, 0, 0, 0]], []);
  let checked = 0;
  for (const s of [CH4, lone]) {
    const r = buildLobeInstances(s, view);
    for (let o = 0; o < r.count * LOBE_FLOATS; o += LOBE_FLOATS) {
      const d = r.data;
      if (!(d[o + 6] > LOBE_STYLE.iso) || d[o + 19] < 0) continue;
      const p = new Float32Array(2 * CONTOUR_RAYS);
      assert.ok(contourAt(d[o + 19], d[o + 11] < 0 ? 1 : 0, d[o + 30], LOBE_STYLE.iso, p));
      const [c, sn, k] = [d[o + 28], d[o + 29], d[o + 31]];
      let worst = 0;
      for (let i = 0; i < CONTOUR_RAYS; i++) {
        const x = d[o + 26] + k * (c * p[2 * i] - sn * p[2 * i + 1]);
        const y = d[o + 27] + k * (sn * p[2 * i] + c * p[2 * i + 1]);
        worst = Math.max(
          worst,
          Math.abs(lobeColumn(r.gauss, d[o + 16], d[o + 17], x, y).n - LOBE_STYLE.iso),
        );
      }
      assert.ok(
        worst < 0.06,
        `part ${o / LOBE_FLOATS}: |n − iso| ≤ ${worst.toFixed(3)} on the silhouette`,
      );
      checked++;
    }
  }
  assert.ok(checked >= 6, `${checked} silhouettes checked`);
});
