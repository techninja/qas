/**
 * Unit tests for the Baseline_Test checks and their harness wiring, using
 * synthetic `qas_sim` output and an injected `run`. No CLI is spawned.
 * **Validates: Requirements 6.1, 7.1, 7.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../registry.js';
import { SimError } from '../harness.js';
import {
  band,
  CASES,
  casesFor,
  expectedBreaks,
  onsetTemp,
  parseProfile,
  profileWell,
  register,
  runBaseline,
  t26Params,
  T26_FRAMES,
  T26_N_HI,
  T26_N_LO,
  T26_PAIR,
  T26_RANGE,
  TARGETS,
  withConfig,
} from './baseline.js';
import { DEFINITIONS, parseApprovals, readUpgradeTodo, THRESHOLDS } from '../thresholds.js';
import { CANDIDATE_MARGIN } from '../metricsStats.js';
import { APPROVED_540, NO_APPROVALS } from './approvalFixture.js';

// Old definitions (no approval rows); the approved T5/T9 are tested below.
const by = Object.fromEntries(casesFor(NO_APPROVALS).map((c) => [c.id, c]));
/** TSV with a header and one row per object. */
const tsv = (/** @type {Record<string, unknown>[]} */ rows) =>
  [Object.keys(rows[0]).join('\t'), ...rows.map((r) => Object.values(r).join('\t'))].join('\n');

test('CASES are T1–T5 and T7–T11, in order (T6 is in experiments.js)', () => {
  assert.deepEqual(
    CASES.map((c) => c.id),
    ['T1', 'T2', 'T3', 'T4', 'T5', 'T7', 'T8', 'T9', 'T10', 'T11'],
  );
});

test('register adds every case as a Gate_Test and T26 as a Target_Test', () => {
  const reg = createRegistry();
  register(reg);
  assert.equal(reg.list().length, 11);
  for (const t of reg.list()) {
    assert.equal(t.kind, t.id === 'T26' ? 'target' : 'gate', t.id);
    assert.equal(typeof t.check, 'function');
    assert.ok(Array.isArray(t.args));
  }
  assert.deepEqual(
    TARGETS.map((t) => t.id),
    ['T26'],
  );
});

test('T1 check: 30 bonds, ke < 2, no break passes; a BROKEN event fails', () => {
  const { check } = by.T1; // detached call works
  const ok = tsv([{ frame: 1, bonds: 30, ke_ratio: 1.2, bond_log: '' }]);
  assert.deepEqual(check(ok, ''), {
    pass: true,
    metric: 'bonds=30 ke=1.20 break=false',
    expected: 'bonds=30 ke<2 break=false',
  });
  const bad = tsv([{ frame: 1, bonds: 30, ke_ratio: 1.2, bond_log: 'BROKEN 1-2' }]);
  assert.equal(check(bad, '').pass, false);
  assert.equal(check('', '').metric, 'no output');
});

test('T5 and T9 take the multi-run yield definition once their rows are approved', () => {
  const old = casesFor(NO_APPROVALS),
    now = casesFor(APPROVED_540);
  for (const id of ['T5', 'T9']) {
    const o = old.find((c) => c.id === id),
      n = now.find((c) => c.id === id);
    assert.ok(!Array.isArray(o?.args[0]), `${id} old: one run`);
    assert.ok(Array.isArray(n?.args[0]), `${id} approved: six seeded runs`);
  }
});
test('T5 check reads the bond-type summary (oh>=4 oo<=2)', () => {
  assert.equal(by.T5.check('', 'bond types = OH:4 OO:2 HH:0').pass, true);
  const r = by.T5.check('', 'bond types = OH:3 OO:3 HH:0');
  assert.deepEqual(r, { pass: false, metric: 'oh=3 oo=3 hh=0', expected: 'oh>=4 oo<=2' });
});

test('T11 check reads the bonds summary line', () => {
  assert.equal(by.T11.check('', '  bonds  OO:6 HO:10').pass, true);
  assert.equal(by.T11.check('', '  bonds  OO:5 HO:10').pass, false);
});

/** `--pair-profile` stdout of a Morse well (depth `De`, minimum at `re`, α 0.022/pm). */
const morseProfile = (De, re, { pe = (u) => u } = {}) => {
  const lines = ['# pair=H-O config=x de=1 r0=1', 'r_pm\tpe_kj\tf_kj_per_pm\tu_eff_kj'];
  for (let r = 790; r >= 0.6 * re; r -= 0.5) {
    const x = Math.exp(-0.022 * (r - re));
    const u = De * ((1 - x) ** 2 - 1);
    lines.push(`${r}\t${pe(u)}\t0\t${u}`);
  }
  return lines.join('\n');
};

test('T3 is the direct H-O pair-profile energy gate against bond.H-O.D and h2o.r_oh', () => {
  const t3 = by.T3;
  assert.equal(t3.direct, true);
  assert.deepEqual(t3.args, ['--pair-profile', 'H,O']);
  const ok = t3.check(morseProfile(487.09, 95.78));
  assert.equal(ok.pass, true, ok.metric);
  assert.match(ok.metric, /^D_e=487\.\d\dkJ\/mol r_e=9[56]\.\dpm/);
  // Inside the band (uncertainty 1 + 5 %: 461.74–512.44) and just outside.
  assert.equal(t3.check(morseProfile(463, 96)).pass, true);
  assert.equal(t3.check(morseProfile(459, 96)).pass, false, '459 is below the D_e band');
  assert.equal(t3.check(morseProfile(80, 96)).pass, false, 'shallow well fails');
  assert.equal(t3.check(morseProfile(487, 102)).pass, false, 'r_e outside 90.94–100.62 pm');
  assert.deepEqual(t3.check(''), { pass: false, metric: 'no profile', expected: t3.expected });
  // The gate reads U_eff, not the reported PE.
  const w = profileWell(parseProfile(morseProfile(80, 96, { pe: (u) => u * 5 })));
  assert.ok(Math.abs(w.De - 80) < 0.01 && Math.abs(w.peWell - 400) < 0.1 && w.re === 96);
});

test('T3 definition: approval row in UPGRADE_TODO.md, margin is the correction-candidate margin', () => {
  const d = DEFINITIONS.T3;
  assert.equal(d.value.margin, CANDIDATE_MARGIN);
  const rows = parseApprovals(readUpgradeTodo()).filter((a) => a.test === 'T3' && a.key === d.key);
  const row = rows.find((a) => a.value === d.value.margin);
  assert.ok(row, 'no T3 energy-gate definition row in "Approved Threshold Updates"');
  assert.equal(row.old, d.old.frames);
  assert.ok(row.maintainer && row.reference);
  assert.ok(
    rows.some((a) => a.value === d.history[1].frames && a.old === d.history[0].frames),
    'earlier T3 definition row kept',
  );
  // The onset records are history only; T26 does not read them.
  for (const r of THRESHOLDS.filter((x) => x.test === 'T3')) assert.equal(r.history, true);
  const [lo, hi] = band({ value: 487.09, uncertainty: 1 }, CANDIDATE_MARGIN);
  assert.ok(Math.abs(lo - 461.74) < 0.01 && Math.abs(hi - 512.44) < 0.01);
});

test('T26 check reports the first temperature with an H-O break, ignoring other pairs', () => {
  const t26 = TARGETS[0];
  const outs = t26.temps.map(() => '');
  // water_cluster slots: H,O,H triplets, so (0,1) is H-O, (0,2) H-H, (1,4) O-O.
  const hh = 'EV\t5\t0\t2\tFORMED\nEV\t9\t0\t2\tBROKEN\nEV\t9\t1\t4\tBROKEN\n';
  const oh = 'EV\t40\t3\t4\tBROKEN\n';
  const none = t26.check(
    outs,
    outs.map(() => hh),
  );
  assert.deepEqual([none.pass, none.metric], [true, 'first_break=noneK']);
  const early = t26.check(
    outs,
    t26.temps.map((t) => (t >= 1500 ? hh + oh : hh)),
  );
  assert.equal(early.pass, false, 'a 1500 K O-H break is far too early for the reference well');
  assert.match(early.metric, /^first_break=1500K n_expected=/);
  for (const a of t26.args) assert.deepEqual([a[1], a.at(-1)], [String(T26_FRAMES), '--events']);
  assert.equal(T26_PAIR, 'H-O');
});

test('T26 range: Arrhenius n(T) = N·τ·ν·exp(−D_e/RT) at the bounds', () => {
  const p = t26Params();
  assert.equal(p.tau, 3e-12);
  assert.ok(Math.abs(p.nu - 1.1488e14) < 1e11);
  const [lo, hi] = T26_RANGE;
  assert.ok(Math.abs(expectedBreaks(lo, p) - T26_N_LO) < 1e-9);
  assert.ok(Math.abs(expectedBreaks(hi, p) - T26_N_HI) < 1e-6);
  assert.ok(lo > 4500 && lo < 5000 && hi > 9000 && hi < 9500, `${lo} ${hi}`);
  assert.ok(onsetTemp(1, p) > lo && onsetTemp(1, p) < hi);
});

test('T7 check computes the H-O-H angle from the last frame', () => {
  const stdout = tsv([{ frame: 5 }]);
  const deg = (104.5 * Math.PI) / 180;
  const stderr = [
    `A\t5\t0\tH\t100\t0\t0\t0\t0`,
    `A\t5\t1\tO\t0\t0\t0\t0\t0`,
    `A\t5\t2\tH\t${100 * Math.cos(deg)}\t${100 * Math.sin(deg)}\t0\t0\t0`,
  ].join('\n');
  const r = by.T7.check(stdout, stderr);
  assert.equal(r.pass, true);
  assert.equal(r.metric, 'mean=104.5° σ=0.0°');
});

test('runBaseline forwards --config (default baseline) on every run', async () => {
  /** @type {string[][]} */
  const seen = [];
  const run = async (/** @type {string[]} */ argv) => (seen.push(argv), { stdout: '', stderr: '' });
  await runBaseline(by.T1, {}, run);
  assert.deepEqual(seen[0], ['water_cluster', '600', '--config', 'baseline']);
  seen.length = 0;
  await runBaseline(TARGETS[0], { config: 'legacy-40a8639' }, run);
  assert.equal(seen.length, TARGETS[0].temps.length);
  for (const a of seen) assert.deepEqual(a.slice(-2), ['--config', 'legacy-40a8639']);
  seen.length = 0;
  await runBaseline(by.T3, { config: 'water-fix-2' }, run);
  assert.deepEqual(seen, [['--pair-profile', 'H,O', '--config', 'water-fix-2']]);
  assert.deepEqual(withConfig(['x'], null), ['x', '--config', 'baseline']);
});

test('runBaseline turns a non-zero qas_sim exit into a failed result with stderr', async () => {
  const run = async (/** @type {string[]} */ argv) => {
    throw new SimError(argv, { code: 101, stdout: '', stderr: 'thread panicked' });
  };
  const r = await runBaseline(by.T9, {}, run);
  assert.equal(r.pass, false);
  assert.equal(r.metric, 'qas_sim exit 101');
  assert.match(String(r.detail), /thread panicked/);
});
