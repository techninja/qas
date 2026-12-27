/**
 * Gaussian instance packing of the Splat_Renderer (canvas-first-ui task
 * 21.2, Req 30.7, 30.9–30.11): one record per fitted Gaussian, turned into
 * the world by the atom's frame and projected at its mean by the shared
 * Camera transform, electron-conserving, partial-charge driven, culled
 * off-screen, dimmed and blurred outside the Focal_Slab, and capped; in
 * Orbitals_Mode (task 21.3) each hybrid lobe turned by its own rotation and
 * coloured by its phase.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { viewTransform, worldToScreen } from '#sim/renderTransform.js';
import { focalSlab, slabFactor } from '#sim/renderSlab.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { GAUSS_STRIDE, transformMixture } from '#sim/splat/orbitalMixture.js';
import { phaseColour } from '#sim/splat/splatCharge.js';
import { bondTerms } from '#sim/splat/splatDensity.js';
import { atomFrame, frameMatrix } from '#sim/splat/splatFrame.js';
import { buildAtomMixture } from '#sim/splat/splatMixtures.js';
import { columnPeak, projectGaussian } from '#sim/splat/splatProject.js';
import {
  BLUR_PM,
  DEFAULT_EXPOSURE,
  INST_FLOATS,
  buildInstances,
} from '#sim/splat/splatInstances.js';

const BOX = [2000, 1200, 600];
const CANVAS = { width: 1000, height: 600 };
const EL = (/** @type {string} */ s) => EL_SYMBOLS.indexOf(s);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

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
  return {
    nAtoms: atoms.length,
    atoms: a,
    nBonds: bonds.length,
    bonds: b,
    box: BOX,
  };
}
const view = (mode = 'ortho', cam = {}) => ({
  xf: viewTransform(
    CANVAS,
    { ppm: 0.5, box: BOX, focus: [1000, 600, 0], persp: mode === 'persp' },
    cam,
  ),
  radius: Infinity,
  slab: focalSlab({ mode, slabDepth: 0, slabThickness: 100 }, BOX[2]),
});
/** Records as objects, with the electrons each draws. @param {{ data: Float32Array, count: number }} r */
const rows = (r, k = 0.5) =>
  Array.from({ length: r.count }, (_, i) => {
    const d = r.data.subarray(i * INST_FLOATS, (i + 1) * INST_FLOATS);
    const [s1, s2] = [Math.hypot(d[2], d[3]), Math.hypot(d[4], d[5])];
    const e = (d[6] * 2 * Math.PI * s1 * s2) / (DEFAULT_EXPOSURE * k * k);
    return {
      sx: d[0],
      sy: d[1],
      s1,
      s2,
      amp: d[6],
      atom: d[7],
      rgb: [d[8], d[9], d[10]],
      kind: d[11],
      e,
    };
  });
const sum = (/** @type {{ e: number }[]} */ r) => r.reduce((t, x) => t + x.e, 0);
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

/** Water's O and H mixtures as the renderer builds them (the O's hybrid lobes in Orbitals_Mode). @param {string} mode */
const waterParts = (mode) => {
  const b = [[96, 0, 0], [-25, 93, 0]]; // prettier-ignore
  const o = buildAtomMixture({ Z: 8, symbol: 'O', q: -0.8 }, mode, atomFrame(b[0], b[1]), false, {
    bonds: b,
    orders: [1, 1],
  });
  const h = buildAtomMixture({ Z: 1, symbol: 'H', q: 0.4 }, mode, atomFrame([-96, 0, 0]));
  return [o, h, h];
};

test('water: every Gaussian of every charge state, electron-conserving, radial ones first', () => {
  for (const mode of ['density', 'orbitals']) {
    const r = rows(buildInstances(WATER, view(), { mode }));
    const n = waterParts(mode).reduce((t, a) => t + a.parts.reduce((s, p) => s + p.mix.n, 0), 0);
    const bonds = mode === 'density' ? 2 : 0; // Density_Mode: one Gaussian per O–H bond (splatDensity.js)
    assert.equal(r.length, n + bonds, `${mode}: one record per Gaussian`);
    near(sum(r), 0.8 * 7 + 0.2 * 6 + 2 * 0.6, 2e-4, `${mode}: electrons drawn`);
    assert.deepEqual(
      [...new Set(r.map((x) => x.atom))],
      mode === 'density' ? [1, 2, 3, 4, 5] : [1, 2, 3],
      'one serial per atom, in order, then one per bond term',
    );
    const o = r.filter((x) => x.atom === 1);
    const firstFlat = o.findIndex((x) => Math.abs(x.kind) < 1.5);
    assert.ok(
      o.slice(0, firstFlat < 0 ? o.length : firstFlat).every((x) => Math.abs(x.kind) === 2),
    );
    const [sx, sy] = worldToScreen(view().xf, 1000, 600, 0);
    for (const x of o.filter((y) => Math.abs(y.kind) === 2)) {
      near(x.sx, sx, 1e-3, 'the O radial Gaussians sit on the O, x');
      near(x.sy, sy, 1e-3, 'y');
    }
    if (mode === 'density')
      assert.ok(
        o.every((x) => x.rgb[2] > x.rgb[0]),
        'O at −0.8 shifts toward electron-rich blue',
      );
  }
});

test('Orbitals_Mode (the default): the phase in two colours, tinted by the charge; the O lobes are hybrids', () => {
  const r = rows(buildInstances(WATER, view()));
  const o = r.filter((x) => x.atom === 1);
  const [plus, minus] = [1, -1].map((s) => phaseColour(s, -0.8).map((v) => v / 255));
  const close = (/** @type {number[]} */ a, /** @type {number[]} */ b) =>
    a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  assert.ok(o.some((x) => x.kind < 0) && o.some((x) => x.kind > 0), 'both phases drawn');
  for (const x of r) {
    const q = x.atom === 1 ? -0.8 : 0.4;
    const want = phaseColour(x.kind < 0 ? -1 : 1, q).map((v) => v / 255);
    assert.ok(close(x.rgb, want), `atom ${x.atom} kind ${x.kind}: ${x.rgb}`);
  }
  assert.ok(o.every((x) => close(x.rgb, x.kind < 0 ? minus : plus)));
  const plusE = sum(o.filter((x) => x.kind > 0));
  assert.ok(plusE > 0.8 * sum(o), `mostly the + lobes: ${plusE} of ${sum(o)}`);
  const d = rows(buildInstances(WATER, view(), { mode: 'density' }));
  assert.ok(
    d.every((x) => x.kind > 0),
    'Density_Mode: one phase',
  );
});

test('the records are the cached mixtures turned by the atom frame and projected at each mean', () => {
  const s = snapshot(
    [
      ['O', 1000, 600, 40, 0],
      ['H', 1060, 640, 100, 0],
      ['H', 950, 690, 0, 0],
    ],
    [
      [0, 1],
      [0, 2],
    ],
  );
  const v = view('persp', { zoom: 2, panX: 60 });
  v.slab = focalSlab({ mode: 'persp', slabDepth: 40, slabThickness: 600 }, BOX[2]);
  const bonds = [[60, 40, 60], [-50, 90, -40]]; // prettier-ignore
  const frame = atomFrame(bonds[0], bonds[1]);
  // Density_Mode: the O keeps its density less the electrons it gives its two bond terms.
  const kept = bondTerms([{ Z: 8, q: 0 }, { Z: 1, q: 0 }, { Z: 1, q: 0 }], [[1, 2], [0], [0]], [[1, 1], [1], [1]]).keep[0]; // prettier-ignore
  for (const mode of ['density', 'orbitals']) {
    const r = rows(buildInstances(s, v, { mode, minVarPx: 0 }), NaN);
    const am = buildAtomMixture({ Z: 8, symbol: 'O', q: 0 }, mode, frame, false, {
      bonds,
      orders: [1, 1],
    });
    const keep = mode === 'density' ? kept : 1;
    if (mode === 'orbitals') assert.ok(am.parts.length === 4 && am.parts.every((x) => x.R));
    const ref = [];
    for (const radial of [1, 0])
      for (const { mix, w, R = frameMatrix(frame) } of am.parts) {
        const g = transformMixture(mix.g, R);
        for (let k = 0, o = 0; k < mix.n; k++, o += GAUSS_STRIDE) {
          if (mix.radial[k] !== radial) continue;
          const c = [1000 + g[o + 1], 600 + g[o + 2], 40 + g[o + 3]];
          const p = projectGaussian(v.xf, c, g.slice(o + 4, o + 10));
          ref.push({ p, amp: DEFAULT_EXPOSURE * columnPeak(w * g[o] * keep, p) });
        }
      }
    const o = r.filter((x) => x.atom === 1);
    assert.equal(o.length, ref.length, mode);
    o.forEach((x, i) => {
      const { p, amp } = ref[i];
      near(x.sx, p.sx, 1e-3, `${mode} centre x ${i}`);
      near(x.sy, p.sy, 1e-3, `${mode} centre y ${i}`);
      near(x.s1 * x.s2, Math.sqrt(p.xx * p.yy - p.xy * p.xy), 1e-3 * x.s1 * x.s2, `area ${i}`);
      near(x.amp, amp, 1e-4 * Math.abs(amp), `${mode} amplitude ${i}`);
    });
  }
});

test('ions draw their own shells; off-screen atoms are culled', () => {
  const s = snapshot(
    [
      ['Na', 900, 600, 0, 1],
      ['Cl', 1100, 600, 0, -1],
      ['O', 1000, 600 + 1200 * 0.45, 0, 0],
    ],
    [],
  );
  const r = rows(buildInstances(s, view('ortho', { zoom: 4 })), 2);
  assert.deepEqual(
    [...new Set(r.map((x) => x.atom))],
    [1, 2],
    'the O far off the zoomed canvas is culled',
  );
  near(sum(r.filter((x) => x.atom === 1)), 8, 2e-3, 'Na⁺ 2s² 2p⁶');
  const cl = r.filter((x) => x.atom === 2);
  assert.ok(cl.length > 0, 'Cl⁻ drawn');
  const spread = (/** @type {typeof r} */ x) => Math.max(...x.map((y) => y.s1));
  assert.ok(spread(r.filter((x) => x.atom === 1)) < spread(cl), 'Na⁺ is the compact cloud');
});

test('outside the Focal_Slab: weight × (1 − dim), Σ′ widened by the blur', () => {
  const s = snapshot(
    [
      ['O', 1000, 600, 0, 0],
      ['O', 1000, 600, 250, 0],
    ],
    [],
  );
  const v = view('persp');
  // Density_Mode: its isotropic Gaussians at the atom centre take no perspective shear,
  // so σ at the two depths differs only by the scale and the blur.
  const r = rows(buildInstances(s, v, { mode: 'density', minVarPx: 0 }), NaN);
  const f = slabFactor(250, v.slab);
  const [sharp, soft] = [r.filter((x) => x.atom === 1), r.filter((x) => x.atom === 2)];
  const k = worldToScreen(v.xf, 1000, 600, 250)[2] * 0.5;
  const k0 = worldToScreen(v.xf, 1000, 600, 0)[2] * 0.5;
  soft.forEach((x, i) => {
    const sigma0 = (sharp[i].s1 / k0) * k;
    near(x.s1 ** 2, sigma0 ** 2 + (k * BLUR_PM * f.blur) ** 2, 1e-3 * x.s1 ** 2, `blurred σ ${i}`);
  });
  const e = (/** @type {typeof r} */ x, /** @type {number} */ kk) =>
    x.reduce((t, y) => t + (y.amp * 2 * Math.PI * y.s1 * y.s2) / (DEFAULT_EXPOSURE * kk * kk), 0);
  near(e(sharp, k0), 6, 1e-3, 'in the slab: all 6 electrons');
  near(e(soft, k), 6 * (1 - f.dim), 1e-3, 'outside: dimmed');
});

test('past the Gaussian cap the rest are dropped, logged once', () => {
  const warn = console.warn;
  const said = /** @type {string[]} */ ([]);
  console.warn = (/** @type {string} */ m) => said.push(m);
  try {
    const scratch = {};
    for (let i = 0; i < 2; i++)
      assert.equal(buildInstances(WATER, view(), { maxGaussians: 5 }, scratch).count, 5);
    assert.equal(said.length, 1);
    assert.match(said[0], /cap of 5/);
  } finally {
    console.warn = warn;
  }
});
