/**
 * The Radioactive_Source's emitters (subatomic-expansion task 3.13; Req 17.4,
 * 11.3): the four kinds with their nuclides' energies and their rates; the
 * schedule emits at once, then at the rate in simulated frames, at most
 * BURST_MAX per Snapshot with a larger backlog skipped; each emission is a
 * fixed function of the source's seed and its index (the replay rule); an
 * isotropic source draws unit directions on the sphere (in the plane for a
 * box with no depth), a beam keeps its direction; and the β energies follow
 * the allowed shape, inside (0, Q) and rising with the quantile.
 * **Validates: Requirements 17.4, 11.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTICLE_KINDS } from './simProtocolLayout.js';
import * as R from './radiationSources.js';

/** A source of kind `kind` placed at frame 100. */
const src = (kind, dir = null, seed = 7) => ({
  ...{ id: seed, seed, kind, x: 500, y: 600, z: -20, dir, f0: 100, n: 0 },
});

test('the kinds: α, β⁻, β⁺ and γ with their nuclides, particles, energies and rates', () => {
  assert.deepEqual(
    R.SOURCE_KINDS.map((k) => [k.key, k.particle, k.glyph, k.like, k.keV ?? k.qKeV, k.rate]),
    [
      ['alpha', 'alpha', 'α', '²⁴¹Am', 5485.56, 1],
      ['beta-', 'electron', 'β⁻', '⁹⁰Sr', 545.9, 4],
      ['beta+', 'positron', 'β⁺', '²²Na', 545.7, 2],
      ['gamma', 'photon', 'γ', '¹³⁷Cs', 661.657, 4],
    ],
  );
  for (const k of R.SOURCE_KINDS) assert.ok(PARTICLE_KINDS.includes(k.particle), k.key);
  assert.ok(Object.isFrozen(R.SOURCE_KINDS) && R.SOURCE_KINDS.every(Object.isFrozen));
  assert.equal(R.sourceKind('alpha'), R.SOURCE_KINDS[0]);
  assert.equal(R.sourceKind('muon'), null);
});

test('the schedule emits at once, then at its rate in frames, at most BURST_MAX a Snapshot', () => {
  const a = src('alpha');
  assert.deepEqual(R.dueEmissions(a, 99), { emit: 0, skip: 0 }, 'before its frame');
  assert.deepEqual(R.dueEmissions(a, 100), { emit: 1, skip: 0 }, 'at once');
  a.n = 1;
  assert.deepEqual(R.dueEmissions(a, 159), { emit: 0, skip: 0 });
  assert.deepEqual(R.dueEmissions(a, 160), { emit: 1, skip: 0 }, '1 per second at 1×');
  const b = src('beta-');
  b.n = 1;
  assert.deepEqual(R.dueEmissions(b, 115), { emit: 1, skip: 0 }, '4 per second: every 15 frames');
  // A hidden tab: 10 s of frames in one Snapshot sends BURST_MAX and skips the rest.
  assert.deepEqual(R.dueEmissions(b, 700), { emit: R.BURST_MAX, skip: 41 - 1 - R.BURST_MAX });
  assert.deepEqual(R.dueEmissions(src('bogus'), 200), { emit: 0, skip: 0 });
  // Over any run the count is the rate times the simulated time, plus the first.
  for (const k of R.SOURCE_KINDS) {
    const s = src(k.key);
    for (let f = 100; f < 100 + 600; f++) s.n += R.dueEmissions(s, f).emit;
    assert.equal(s.n, 10 * k.rate, `${k.key} over 10 s`);
  }
});

test('an emission is a fixed function of the seed and index; beams keep their direction', () => {
  const iso = src('gamma');
  const e = R.emission(iso, 3, 1600);
  assert.deepEqual(e, R.emission(src('gamma'), 3, 1600), 'replays bit for bit');
  assert.notDeepEqual(e, R.emission(iso, 4, 1600), 'the next index differs');
  assert.notDeepEqual(e, R.emission(src('gamma', null, 8), 3, 1600), 'another seed differs');
  assert.deepEqual([e.kind, e.x, e.y, e.z, e.ke], ['photon', 500, 600, -20, 661.657]);
  const beam = R.emission(src('alpha', [0.6, 0.8, 0]), 0, 1600);
  assert.deepEqual(
    [beam.kind, beam.dx, beam.dy, beam.dz, beam.ke],
    ['alpha', 0.6, 0.8, 0, 5485.56],
  );
  // Isotropic: unit vectors, the sphere with depth (both hemispheres), the plane without.
  let up = 0;
  for (let n = 0; n < 400; n++) {
    const d = R.emission(iso, n, 1600);
    assert.ok(Math.abs(Math.hypot(d.dx, d.dy, d.dz) - 1) < 1e-12, `unit ${n}`);
    up += d.dz > 0 ? 1 : 0;
    assert.equal(R.emission(iso, n, 0).dz, 0, 'no depth: in the x–y plane');
  }
  assert.ok(up > 160 && up < 240, `half the sphere: ${up} of 400 up`);
  for (let n = 0; n < 50; n++) assert.ok(R.u01(1, n, 0) > 0 && R.u01(1, n, 0) < 1);
});

test('β energies follow the allowed shape: inside (0, Q), rising with the quantile', () => {
  const q = 545.9;
  let last = -1;
  let sum = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) {
    const t = R.betaKeV(q, (i + 0.5) / N);
    assert.ok(t > 0 && t < q, `T ${t}`);
    assert.ok(t >= last, 'monotone in u');
    last = t;
    sum += t;
  }
  // The mean of p·E·(Q − T)² on [0, Q], by a fine direct sum.
  let [num, den] = [0, 0];
  for (let i = 0; i < 20000; i++) {
    const t = ((i + 0.5) * q) / 20000;
    const w = Math.sqrt(t * (t + 2 * R.M_E_KEV)) * (t + R.M_E_KEV) * (q - t) ** 2;
    [num, den] = [num + t * w, den + w];
  }
  assert.ok(Math.abs(sum / N - num / den) < 2, `mean ${sum / N} vs ${num / den} keV`);
  const b = R.emission(src('beta+'), 5, 1600);
  assert.ok(b.kind === 'positron' && b.ke > 0 && b.ke < 545.7);
});
