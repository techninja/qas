/**
 * Task 5.40: T5, T9, T24 and T29 apply the old definition without an
 * approval row and the proposed one with it (or under `--proposed`).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES_T1_T5 } from './baselineCasesT1T5.js';
import { CASES_T7_T11 } from './baselineCasesT7T11.js';
import { activeCase, seedsOf, yieldArgvs } from './baselineProposed.js';
import { T24, T24_MATRIX } from './experimentsT24.js';
import { T21_RETIRED, activeExperiments } from './experiments.js';
import { T29, T29_MATRIX, checkT29 } from './phaseA1.js';
import { T5_DEF, T9_DEF, T24_DEFS, T29_DEF } from './reactionDefs.js';
import { YIELD_SEEDS } from './reactionYield.js';
import { casesFor } from './baseline.js';
import { parseApprovals, readUpgradeTodo } from '../thresholdApprovals.js';
import { APPROVED_540, NO_APPROVALS } from './approvalFixture.js';

const approved = (/** @type {string} */ id, /** @type {number} */ value) =>
  `### Approved Threshold Updates\n\n| Test | Key | Old | New | Reference | Approved by |\n|---|---|---|---|---|---|\n` +
  `| ${id} | definition | old | \`${value}\` frames | derivation | maintainer |\n`;
const T5_OLD = CASES_T1_T5.find((c) => c.id === 'T5');
const T9_OLD = CASES_T7_T11.find((c) => c.id === 'T9');
const molecules = (/** @type {Record<string, number>} */ m) =>
  `  molecules  ${Object.entries(m)
    .map(([k, v]) => `${k}:${v}`)
    .join(' ')}\n`;

test('without approval rows: the cases, T24 and T29 keep their old definitions', () => {
  const cases = casesFor(NO_APPROVALS);
  assert.deepEqual(cases.find((c) => c.id === 'T5')?.args, T5_OLD?.args);
  assert.deepEqual(cases.find((c) => c.id === 'T9')?.args, T9_OLD?.args);
  assert.equal(T24.matrix({}, NO_APPROVALS), T24_MATRIX);
  assert.equal(T29.matrix({}, NO_APPROVALS), T29_MATRIX);
});
test('with the five task 5.40 rows approved: T5, T9, T24 and T29 take the yield definitions', () => {
  const cases = casesFor(APPROVED_540);
  assert.deepEqual(cases.find((c) => c.id === 'T5')?.args, yieldArgvs(T5_DEF));
  assert.deepEqual(cases.find((c) => c.id === 'T9')?.args, yieldArgvs(T9_DEF));
  assert.notEqual(T24.matrix({}, APPROVED_540), T24_MATRIX);
  assert.notEqual(T29.matrix({}, APPROVED_540), T29_MATRIX);
});
test('parseApprovals reads the five task 5.40 rows of the repo UPGRADE_TODO.md', () => {
  // The last definition row per test is the one in force (T24 also has its 2026-11-24 row).
  const got = {};
  for (const r of parseApprovals(readUpgradeTodo()))
    if (r.key === 'definition' && ['T5', 'T9', 'T24', 'T29', 'T21'].includes(r.test))
      got[r.test] = r.value;
  assert.deepEqual(got, { T5: 40000, T9: 6000, T24: 40000, T29: 20000, T21: 0 });
});

test('T5/T9: old case without the row; six seeded --molecules runs with it or under --proposed', () => {
  assert.equal(activeCase(/** @type {any} */ (T5_OLD), {}, ''), T5_OLD);
  const t5 = activeCase(/** @type {any} */ (T5_OLD), {}, approved('T5', T5_DEF.frames));
  assert.deepEqual(t5.args, yieldArgvs(T5_DEF));
  assert.deepEqual(t5.args[0], [
    'knallgas',
    '40000',
    '--spark',
    '--bath',
    '1500',
    '--seed',
    '11',
    '--molecules',
  ]);
  assert.deepEqual(seedsOf(), [11, 12, 13, 14, 15, 16]);
  const t9 = activeCase(/** @type {any} */ (T9_OLD), { proposed: true }, '');
  assert.deepEqual(t9.args[5], [
    'h2_f2',
    '6000',
    '--spark',
    '--photon',
    '420',
    '--bath',
    '298',
    '--seed',
    '16',
    '--molecules',
  ]);
  // Wrong window in the row: not this definition.
  assert.equal(activeCase(/** @type {any} */ (T9_OLD), {}, approved('T9', 500)), T9_OLD);
  const { check } = t9;
  const pass = check(
    [],
    YIELD_SEEDS.map((_, k) => molecules({ HF: k < 4 ? 2 : 0, F2: 3, H2: 2 })),
  );
  assert.equal(pass.pass, true, pass.detail);
  assert.match(pass.metric, /HF_total=8 floor=8/);
  const none = check(
    [],
    YIELD_SEEDS.map(() => molecules({ F2: 4, H2: 4 })),
  );
  assert.equal(none.pass, false);
  assert.equal(check([], ['no line']).pass, false);
});

test('T24: proposed matrix and check per scene with the no-ignition blocks', () => {
  const md = approved('T24', T24_DEFS[0].frames);
  assert.deepEqual(
    T24.matrix({}, md).map((b) => b.id),
    ['k_run', 'k_ctl', 'k3d_run', 'k3d_ctl'],
  );
  assert.deepEqual(
    T24.matrix({ proposed: true }, '').map((b) => b.axes.bath[0]),
    [1500, 1500, 1500, 1500],
  );
  assert.equal(T24.matrix({}, approved('T24', 3000)), T24_MATRIX);
  const block = (/** @type {string} */ id, /** @type {Record<string, number>} */ p) =>
    YIELD_SEEDS.map((_, k) => ({
      block: id,
      seed: 11 + k,
      status: 'ok',
      overflow: 0,
      products: p,
    }));
  const rows = [
    ...block('k_run', { H2O: 1, H2: 7, O2: 3 }),
    ...block('k_ctl', { H2: 8, O2: 4 }),
    ...block('k3d_run', { H2O: 2, H2: 62, O2: 30 }),
    ...block('k3d_ctl', { H2: 64, O2: 32 }),
  ];
  const r = T24.check(rows, {}, md);
  assert.equal(r.pass, true, r.detail);
  assert.equal(r.metrics['knallgas_3d_ign.H2O_total'], 12);
  const lost = T24.check(
    [...rows.slice(0, 18), ...block('k3d_ctl', { H2: 62, H2O2: 2, O2: 30 })],
    {},
    md,
  );
  assert.equal(lost.pass, false);
  assert.match(lost.detail, /knallgas_3d_ign: FAIL no-ignition reactants lost on 6 seed/);
  assert.deepEqual(
    [lost.metrics['knallgas.pass'], lost.metrics['knallgas_3d_ign.pass']],
    [true, false],
  );
  // The `knallgas` no-ignition block is reported only (G49 H₂O₂ there is not the old block's).
  const kHot = [
    ...rows.slice(0, 6),
    ...block('k_ctl', { H2: 7, H2O2: 1, O2: 3 }),
    ...rows.slice(12),
  ];
  const r2 = T24.check(kHot, {}, md);
  assert.equal(r2.pass, true, r2.detail);
  assert.equal(r2.metrics['knallgas.control_intact'], '0/6');
});

test('T21 stays until its retirement row (New `0`) is approved', () => {
  const ids = (/** @type {any[]} */ es) => es.map((e) => e.id);
  assert.ok(ids(activeExperiments('')).includes('T21'));
  assert.ok(!ids(activeExperiments(approved('T21', T21_RETIRED))).includes('T21'));
  assert.equal(
    activeExperiments(approved('T21', T21_RETIRED)).length,
    activeExperiments('').length - 1,
  );
});

test('T29: proposed blocks and check (HCl sum, no-ignition reactants), barriers still reported', async () => {
  const md = approved('T29', T29_DEF.frames);
  assert.deepEqual(
    T29.matrix({}, md).map((b) => b.id),
    ['run', 'ctl'],
  );
  const block = (/** @type {string} */ id, /** @type {Record<string, number>} */ p) =>
    YIELD_SEEDS.map((_, k) => ({
      block: id,
      seed: 29 + k,
      status: 'ok',
      overflow: 0,
      products: p,
    }));
  const rows = [
    ...block('run', { HCl: 26, H2: 19, Cl2: 19 }),
    ...block('ctl', { H2: 32, Cl2: 32 }),
  ];
  const fakeRun = async () => ({
    stdout: 'xi_pm\te_kj\n0\t1\n# barrier_kj=33 reaction_kj=-4\n',
    stderr: '',
  });
  const r = await checkT29(rows, {}, /** @type {any} */ (fakeRun), md);
  assert.equal(r.pass, true, r.detail);
  assert.equal(r.metrics.HCl_total, 156);
  // Old block's thermal HCl: the no-ignition run makes HCl.
  const hot = await checkT29(
    [...rows.slice(0, 6), ...block('ctl', { HCl: 46, H2: 9, Cl2: 9 })],
    {},
    /** @type {any} */ (fakeRun),
    md,
  );
  assert.equal(hot.pass, false);
  // Without the row the same rows go through the old per-seed HCl ≥ 32 check.
  assert.equal((await checkT29(rows, {}, /** @type {any} */ (fakeRun), '')).pass, false);
});
