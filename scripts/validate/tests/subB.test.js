/**
 * Unit tests of the Phase B half-life Target_Tests (subatomic-expansion task
 * 3.15): the per-run accounting on hand-written CLI lines, the fit and its
 * band, the branch check, the Nuclide_Table lookup, the CLI arguments, and
 * two real `qas_sim` runs (skipped when the binary is missing).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { simBin } from '../../lib/cli.js';
import { account, counters, emptyAccount, hostSlots, merge } from './subBAccount.js';
import { FRAME_S, branchCheck, clockFor, fitHalfLife, frameP, tableEntry } from './subBFit.js';
import { caseArgs, pool, runSeeds } from './subBRuns.js';
import { judge } from './subBJudge.js';
import { FIT_CASES, fitCase, runI128 } from './subB.js';

/** A DE line: frame, sub, slot, (z0, n0) → (z1, n1), mode; the other columns 0. */
const de = (f, sub, slot, z0, n0, z1, n1, mode) =>
  ['DE', f, sub, slot, z0, n0, z1, n1, 0, 0, mode, ...Array(9).fill(0)].join('\t');
/** An NC line: frame, slot, (z0, n0) → (z1, n1); the other columns 0. */
const nc = (f, slot, z0, n0, z1, n1) =>
  ['NC', f, 0, 'neutron', slot, z0, n0, z1, n1, ...Array(14).fill(0)].join('\t');
const comp = (slot, z, n) => ['COMP', slot, z, n, z, 0, 0].join('\t');
const I128 = { z: 53, n: 75 };

test('account: entries, decays, censoring and survivors of one run', () => {
  const err = [
    de(9, 0, 0, 53, 75, 54, 74, 'beta-'), // loaded, decays after 10 boundaries
    nc(19, 2, 53, 74, 53, 75), // made at 19, at risk from 20
    de(29, 0, 2, 53, 75, 52, 76, 'EC'), // … decays at 29: 10 boundaries
    nc(89, 3, 53, 74, 53, 75), // made at 89, survives 90…99: 10
    de(49, 0, 4, 52, 76, 53, 75, 'beta-'), // a daughter at 49, at risk from 50
    nc(59, 4, 53, 75, 53, 76), // captured away at 59: censored after 10
    de(5, 1, 6, 53, 75, 54, 74, 'beta-'), // a later step: not a decision
    de(7, 0, 5, 54, 74, 54, 73, 'beta-'), // another nuclide
    ...[comp(0, 54, 74), comp(1, 53, 75), comp(2, 52, 76), comp(3, 53, 75)],
    ...[comp(4, 53, 76), comp(5, 54, 73), comp(6, 54, 74)],
  ].join('\n');
  const a = account(err, I128, 100);
  // Slot 1 is loaded and survives 100 boundaries.
  assert.deepEqual(a, {
    ...emptyAccount(),
    ...{ runs: 1, atoms: 5, decays: 2, exposure: 140, censored: 1, anomalies: 0 },
    modes: { 'beta-': 1, EC: 1 },
  });
  // A final state the events do not explain, and an exit with no entry.
  const bad = [de(3, 0, 0, 53, 75, 54, 74, 'beta-'), comp(0, 53, 75)].join('\n');
  assert.equal(account(bad, I128, 10).anomalies, 1);
  const twice = [de(3, 0, 0, 53, 75, 54, 74, 'beta-'), de(4, 0, 0, 53, 75, 54, 74, 'EC')];
  assert.equal(account(twice.join('\n'), I128, 10).anomalies, 1);
});

test('merge, counters and hostSlots', () => {
  const a = { ...emptyAccount(), runs: 1, atoms: 2, decays: 1, exposure: 9, modes: { EC: 1 } };
  const b = { ...emptyAccount(), runs: 1, atoms: 3, decays: 2, exposure: 4, modes: { EC: 1, 'beta-': 1 } }; // prettier-ignore
  assert.deepEqual(merge(a, b), {
    ...{ runs: 2, atoms: 5, decays: 3, exposure: 13, censored: 0, anomalies: 0 },
    modes: { EC: 2, 'beta-': 1 },
  });
  const err = '[decay] decay_scale=3.33e15 decays=7 log_overflow=1 void_ec=2\n[capture] xs_scale=1e8 captured=1 log_overflow=4 protons=0'; // prettier-ignore
  assert.deepEqual(counters(err), { scale: 3.33e15, lost: 7 });
  assert.deepEqual(counters('nothing'), { scale: NaN, lost: NaN });
  const load = [comp(0, 83, 127), comp(1, 11, 11), comp(2, 83, 127)].join('\n');
  assert.deepEqual(hostSlots(load, { z: 83, n: 127 }), [0, 2]);
});

test('fitHalfLife: the MLE, its 3σ binomial band and the clock', () => {
  const t = 100;
  const s = clockFor(t, 50);
  assert.equal(s * FRAME_S * 50, t);
  const p0 = frameP(t, s);
  assert.ok(Math.abs(p0 - (1 - 2 ** (-1 / 50))) < 1e-15);
  const E = 1e5;
  const sigma = Math.sqrt((p0 * (1 - p0)) / E);
  const on = fitHalfLife({ decays: p0 * E, exposure: E }, t, s);
  assert.ok(Math.abs(on.fitS / t - 1) < 1e-12 && Math.abs(on.z) < 1e-9 && on.pass);
  assert.ok(Math.abs(on.shownFrames - 50) < 1e-9);
  assert.ok(on.band[0] < t && t < on.band[1]);
  // The band's ends are p₀ ± 3σ.
  const edge = fitHalfLife({ decays: (p0 + 3 * sigma) * E, exposure: E }, t, s);
  assert.ok(Math.abs(edge.fitS - on.band[0]) < 1e-9 * t);
  assert.ok(!fitHalfLife({ decays: (p0 - 3.01 * sigma) * E, exposure: E }, t, s).pass);
  assert.ok(!fitHalfLife({ decays: 0, exposure: 0 }, t, s).pass);
});

test('branchCheck: a 3σ binomial band; a branch of 1 takes every decay', () => {
  assert.equal(branchCheck({ 'beta-': 931 }, 1000, 'beta-', 0.931).z, 0);
  assert.ok(branchCheck({ 'beta-': 931 }, 1000, 'beta-', 0.931).pass);
  assert.ok(!branchCheck({ 'beta-': 880 }, 1000, 'beta-', 0.931).pass); // −6.4σ
  assert.ok(branchCheck({ alpha: 5 }, 5, 'alpha', 1).pass);
  assert.ok(!branchCheck({ alpha: 4, 'beta-': 1 }, 5, 'alpha', 1).pass);
});

test('tableEntry reads λ where the kernel does', () => {
  const h3 = tableEntry(1, 2);
  assert.deepEqual([h3?.tier, h3?.halfLifeS, h3?.mode, h3?.branch], ['Detailed_Tier', 388781328.00697345, 'beta-', 1]); // prettier-ignore
  const i = tableEntry(53, 75);
  assert.deepEqual([i?.tier, i?.text, i?.mode, i?.branch], ['Detailed_Tier', '24.99 m', 'beta-', 0.931]); // prettier-ignore
  assert.deepEqual([tableEntry(11, 11)?.mode, tableEntry(11, 11)?.branch], ['beta+', 0.9057]);
  const po = tableEntry(84, 127);
  assert.deepEqual([po?.tier, po?.halfLifeS, po?.mode, po?.branch], ['Full_Tier', 0.516, 'alpha', 1]); // prettier-ignore
  assert.equal(tableEntry(1, 0), null); // ¹H is stable
});

test('caseArgs, fitCase and pool', async () => {
  const po = fitCase(FIT_CASES.find((c) => c.name === 'Po-211'));
  assert.deepEqual([po.op, po.host, po.frames, po.scale], ['+p', { z: 83, n: 127 }, 200, 0.516 / (50 * FRAME_S)]); // prettier-ignore
  assert.deepEqual(caseArgs(po, 7, [0, 2]), [
    ...['decay_chain', '200', '--events', '--comp', '--no-timing', '--seed', '7'],
    ...['--decay-scale', String(po.scale), '--tickle', '0:0:+p', '--tickle', '0:2:+p'],
  ]);
  assert.deepEqual(caseArgs({ scene: 'x', frames: 5, xsScale: 0 }, 1).slice(-2), ['--cross-section-scale', '0']); // prettier-ignore
  let live = 0;
  let most = 0;
  const out = await pool([3, 1, 2, 5], async (x) => {
    most = Math.max(most, ++live);
    await new Promise((r) => setTimeout(r, x));
    live--;
    return x * 2;
  }, 2); // prettier-ignore
  assert.deepEqual([out, most], [[6, 2, 4, 10], 2]);
});

/** A pooled result of `atoms` atoms that fits half-life `t` at clock `s`, `share` of it β⁻. */
function pooled(t, s, { atoms = 2000, share = 1 } = {}) {
  const exposure = 200000;
  const decays = Math.round(frameP(t, s) * exposure);
  const beta = Math.round(share * decays);
  const modes = { 'beta-': beta, EC: decays - beta };
  return { ...emptyAccount(), runs: 1, atoms, decays, exposure, modes, lost: 0, scales: [s], seconds: 1 }; // prettier-ignore
}

test('judge and runI128 fail a lost event, an anomaly, another clock, too few atoms or a branch', async () => {
  const c = { name: 'H-3', target: { z: 1, n: 2 }, scene: 'x', seeds: [1, 1], frames: 200 };
  const t = 388781328.00697345;
  const s = clockFor(t, 50);
  assert.ok(judge(c, pooled(t, s), s).pass);
  for (const bad of [{ lost: 1 }, { anomalies: 1 }, { scales: [s, 1] }, { atoms: 999 }])
    assert.ok(!judge(c, { ...pooled(t, s), ...bad }, s).pass, JSON.stringify(bad));
  const i = 1499.3999999999999;
  const k = 3.33e15;
  assert.ok((await runI128(async () => pooled(i, k, { share: 0.931 }))).pass);
  const off = await runI128(async () => pooled(i, k, { share: 0.85 }));
  assert.ok(!off.pass && /beta- share 0\.85/.test(off.detail), off.detail);
});

const skip = existsSync(simBin()) ? false : 'qas_sim not built';
test(
  'real runs: ²¹⁰Po born from ²¹⁰Bi and ²¹¹Po made by +p are all accounted',
  { skip },
  async () => {
    for (const name of ['Po-210', 'Po-211']) {
      const c = { ...fitCase(FIT_CASES.find((x) => x.name === name)), frames: 60, seeds: [7, 2] };
      const r = await runSeeds(c);
      assert.deepEqual([r.atoms, r.anomalies, r.lost, r.scales], [32, 0, 0, [c.scale]], name);
      assert.ok(r.decays > 10 && r.decays === r.modes.alpha, `${name}: ${JSON.stringify(r)}`);
    }
  },
);
