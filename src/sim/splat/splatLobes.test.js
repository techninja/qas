/**
 * Orbitals_Mode lobe records (canvas-first-ui task 21.5; design §23
 * "Orbitals_Mode lobe contrast"): each lobe merges both charge states per
 * phase, keeping its electrons; its + part peaks at n₀ = 1 and a hybrid's −
 * back lobe at its share; the per-pixel max over the lobes resolves water's
 * two lone pairs (about 2:1, against 1.12:1 for the summed density); N₂'s π
 * lobes carry both phases in their two colours; the slab's dim and blur ride
 * along; and the shared look functions behave.
 * **Validates: Requirements 30.15, 30.16**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAUSS_STRIDE } from '#sim/splat/orbitalMixture.js';
import { buildLobeInstances, LOBE_FLOATS, mergeLobes, tintOf } from '#sim/splat/splatLobes.js';
import {
  LOBE_STYLE,
  isoRadius,
  lobeFill,
  lobeProfile,
  lobeRim,
} from '#sim/splat/splatLobeStyle.js';
import { buildAtomMixture } from '#sim/splat/splatMixtures.js';
import { atomFrame, frameMatrix } from '#sim/splat/splatFrame.js';
import { mahalanobis2 } from '#sim/splat/splatGradient.js';
import { viewTransform } from '#sim/renderTransform.js';
import { focalSlab } from '#sim/renderSlab.js';
import { ATOM_STRIDE, BOND_STRIDE } from '#sim/simProtocolLayout.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { PHASE_TINT_MAX } from '#sim/splat/splatCharge.js';

const BOX = [2000, 1200, 600];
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
const view = (extra = {}) => ({
  xf: viewTransform({ width: 600, height: 600 }, { ppm: 1, box: BOX, focus: C }),
  radius: Infinity,
  ...extra,
});
/** Water seen along its H–H axis (screen x the bisector, y the lone-pair plane normal). */
const WATER = snap(
  [
    ['O', 0, 0, 0, -0.8],
    ['H', 96 * Math.cos(half), 0, 96 * Math.sin(half), 0.4],
    ['H', 96 * Math.cos(half), 0, -96 * Math.sin(half), 0.4],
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
const recs = (r) =>
  Array.from({ length: r.count }, (_, i) => {
    const d = r.data.subarray(i * LOBE_FLOATS, (i + 1) * LOBE_FLOATS);
    return {
      sx: d[0],
      sy: d[1],
      n0: d[6],
      keep: d[7],
      rgb: [...d.subarray(8, 11)],
      sign: d[11],
      blur: d[12],
      tint: [d[13], d[14]],
      lobe: d[15],
    };
  });
/** The per-pixel max of the parts' normalised density at screen (x, y) px. */
const maxN = (r, x, y) => {
  let best = 0;
  for (let i = 0; i < r.count; i++)
    best = Math.max(
      best,
      r.data[i * LOBE_FLOATS + 6] * lobeProfile(mahalanobis2(r.data, i * LOBE_FLOATS, x, y)),
    );
  return best;
};

test('a lobe merges its Gaussians of both charge states per phase and keeps their electrons', () => {
  const bonding = {
    bonds: [
      [96, 0, 0],
      [-24, 93, 0],
    ],
    orders: [1, 1],
  };
  const am = buildAtomMixture(
    { Z: 8, symbol: 'O', q: -0.8 },
    'orbitals',
    atomFrame(...bonding.bonds),
    true,
    bonding,
  );
  const lobes = mergeLobes(am.parts, frameMatrix(am.frame));
  assert.equal(lobes.size, 4, 'two O–H lobes and two lone pairs, both charge states together');
  let merged = 0;
  for (const { acc } of lobes.values()) merged += acc[0][0] + acc[1][0];
  const drawn = am.parts.reduce((t, p) => {
    for (let o = 0; o < p.mix.g.length; o += GAUSS_STRIDE) t += p.w * p.mix.g[o];
    return t;
  }, 0);
  assert.ok(Math.abs(merged - drawn) < 1e-9 && Math.abs(drawn - 6.8) < 1e-6, `${merged} e`);
});

test('the + part of each lobe peaks at n₀ = 1, a back lobe at its share; colours and tints by phase and charge', () => {
  const r = buildLobeInstances(WATER, view());
  const all = recs(r);
  assert.equal(r.lobes, 6, '4 O lobes and the two H 1s');
  const plus = all.filter((x) => x.sign > 0);
  const minus = all.filter((x) => x.sign < 0);
  assert.equal(plus.length, 6);
  for (const x of plus)
    assert.ok(x.n0 <= 1 + 1e-6 && x.n0 >= 1 - LOBE_STYLE.depthTie - 1e-6, `${x.n0}`);
  assert.ok(
    minus.length > 0 && minus.every((x) => x.n0 > 0.15 && x.n0 < 0.3),
    'the sp³ back lobes, ≈ 0.21',
  );
  for (const x of plus) assert.ok(x.rgb[0] > x.rgb[2], 'the + phase is warm');
  for (const x of minus) assert.ok(x.rgb[2] > x.rgb[0], 'the − phase is cool');
  const o = all.filter((x) => x.lobe <= 4);
  assert.ok(
    o.every((x) => x.tint[0] > 0.19 && x.tint[1] === 0),
    'O at −0.8 tints toward RICH',
  );
  assert.deepEqual(
    tintOf(-0.8).map((v) => +v.toFixed(3)),
    [0.2, 0],
  );
  assert.deepEqual(tintOf(2), [0, PHASE_TINT_MAX], 'a cation tints toward POOR, at most the cap');
});

test('the per-pixel max over lobes resolves water’s two lone pairs, about 2:1', () => {
  const r = buildLobeInstances(WATER, view());
  const at = (pm, deg) =>
    maxN(r, 300 + pm * Math.cos((deg * Math.PI) / 180), 300 + pm * Math.sin((deg * Math.PI) / 180));
  // 0° toward the H atoms, 180° between the lone pairs (at ±120° on screen).
  for (const pm of [25, 40]) {
    const lp = Math.min(at(pm, 120), at(pm, 240));
    const gap = at(pm, 180);
    assert.ok(
      lp / gap >= 1.8,
      `r ${pm} pm: lone pairs ${lp.toFixed(2)}, between ${gap.toFixed(2)}`,
    );
    assert.ok(gap < LOBE_STYLE.iso && lp > LOBE_STYLE.iso, 'the iso line runs between them');
  }
});

test('N₂ side on: the in-plane π p orbitals draw both phases at n₀ = 1; end on, only the front part', () => {
  const all = recs(buildLobeInstances(N2, view()));
  const byLobe = new Map();
  for (const x of all) byLobe.set(x.lobe, [...(byLobe.get(x.lobe) ?? []), x]);
  const both = [...byLobe.values()].filter((l) => l.length === 2);
  assert.equal(both.length, 2, 'one π orbital per N in the screen plane, both phases');
  for (const l of both) {
    assert.deepEqual(l.map((x) => x.sign).sort(), [-1, 1]);
    assert.ok(l.every((x) => Math.abs(x.n0 - 1) < 1e-6));
    const [plus, minus] = [l.find((x) => x.sign > 0), l.find((x) => x.sign < 0)];
    assert.ok(plus.rgb[0] > plus.rgb[2] && minus.rgb[2] > minus.rgb[0], 'orange +, sky blue −');
  }
  // Both N sit on the screen's centre line (y 300 px): the π bond's + lobes are on one side of it.
  const side = both.map((l) => Math.sign(/** @type {any} */ (l.find((x) => x.sign > 0)).sy - 300));
  assert.ok(side[0] !== 0 && side[1] === side[0], `the + lobes of the π bond on one side: ${side}`);
  const single = [...byLobe.values()].filter((l) => l.length === 1);
  assert.equal(
    single.length,
    6,
    'per N its σ lobe, lone pair, and the end-on π orbital’s front part',
  );
  assert.equal(all.length, 10);
});

test('outside the Focal_Slab a lobe carries the dim as its keep and the blur', () => {
  const s = snap(
    [
      ['O', -150, 0, 0, 0],
      ['O', 150, 0, -250, 0],
    ],
    [],
  );
  const slab = focalSlab({ mode: 'persp', slabDepth: 0, slabThickness: 100 }, BOX[2]);
  assert.ok(slab.active);
  const all = recs(buildLobeInstances(s, view({ slab })));
  const near = all.filter((x) => x.keep === 1 && x.blur === 0);
  const far = all.filter((x) => x.keep < 1);
  assert.ok(near.length > 0 && far.length > 0);
  assert.ok(far.every((x) => x.blur > 0 && x.keep < 0.66));
});

test('the look: fill rises with n through the iso level, the rim is thin, isoRadius inverts the profile', () => {
  const S = LOBE_STYLE;
  assert.equal(lobeFill(0.05), 0, 'nothing below the glow');
  assert.ok(Math.abs(lobeFill(S.iso + 0.1) - S.fill) < 0.1);
  assert.ok(Math.abs(lobeFill(1) - S.core) < 1e-9);
  let prev = 0;
  for (let n = 0; n <= 1; n += 0.01) {
    assert.ok(lobeFill(n) >= prev - 1e-12, `monotone at ${n.toFixed(2)}`);
    prev = lobeFill(n);
  }
  assert.ok(Math.abs(lobeFill(1, 0.5) - 0.5 * S.core) < 1e-9, 'scaled by the keep');
  assert.ok(Math.abs(lobeRim(0) - S.rim) < 1e-9);
  assert.equal(lobeRim(S.rimPx + 0.5), 0);
  assert.equal(lobeRim(0, 1, 1), 0, 'no rim at full blur');
  for (const n0 of [1, 0.8, 0.6])
    assert.ok(Math.abs(n0 * lobeProfile(isoRadius(n0) ** 2) - S.iso) < 1e-9);
  assert.equal(isoRadius(0.4), 0, 'a part below the iso level has no outline');
});
