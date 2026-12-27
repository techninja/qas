/** Unit tests for the Phase A Path_Profile barrier checks (T27, T29 helper). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SimError } from '../harness.js';
import { checkBarrier, pathBarrier, runBarrierCheck, TESTS } from './phaseA1.js';
import { refEntry } from './baselineT3.js';
const profile = (barrier, extra = '') =>
  `xi_pm\te_kj\n0\t1\n# barrier_kj=${barrier} reaction_kj=-93.3${extra}\n`;
const fakeRun =
  (stdout, seen = []) =>
  async (argv) => (seen.push(argv), { stdout, stderr: '' });
test('T27 is a phase A target test', () => {
  const t = TESTS.find((x) => x.id === 'T27');
  assert.equal(t.kind, 'target');
  assert.equal(typeof t.run, 'function');
});
test('pathBarrier spawns --path-profile with the context config (default baseline)', async () => {
  const seen = [];
  await pathBarrier('cl_h2', { config: 'leps-oh' }, fakeRun(profile(81.1), seen));
  await pathBarrier('h_cl2', {}, fakeRun(profile(39.5), seen));
  assert.deepEqual(seen, [
    ['--path-profile', 'cl_h2', '--config', 'leps-oh'],
    ['--path-profile', 'h_cl2', '--config', 'baseline'],
  ]);
});
test('T27 check: baseline 28.0 fails, 20.9 passes against 20.50 ± 1.865', async () => {
  const entry = refEntry('rxn.oh_h2.barrier');
  const fail = await runBarrierCheck('oh_h2', {}, fakeRun(profile(27.998)));
  assert.equal(fail.pass, false);
  assert.equal(fail.expected['rxn.oh_h2.barrier'], '20.5 ± 1.865 kJ/mol');
  assert.equal(fail.metrics.oh_h2_barrier_kj, 27.998);
  assert.equal(
    checkBarrier(
      'oh_h2',
      { barrier: 20.9, barrier_kj: 20.9, barrier_nr_kj: null, reaction_kj: null, unconverged: 0 },
      entry,
    ).pass,
    true,
  );
  assert.equal(
    checkBarrier(
      'oh_h2',
      { barrier: 22.4, barrier_kj: 22.4, barrier_nr_kj: null, reaction_kj: null, unconverged: 0 },
      entry,
    ).pass,
    false,
  );
});
test('T27 reads barrier_nr_kj when present', async () => {
  const r = await runBarrierCheck('oh_h2', {}, fakeRun(profile(21.34, ' barrier_nr_kj=20.6')));
  assert.equal(r.pass, true);
  assert.equal(r.metrics.oh_h2_barrier_kj, 20.6);
  assert.match(r.detail, /barrier_nr_kj=20\.6/);
});
test('T29 barrier entries resolve and a missing barrier fails', () => {
  for (const id of ['cl_h2', 'h_cl2']) {
    const r = checkBarrier(id, {
      barrier: null,
      barrier_kj: null,
      barrier_nr_kj: null,
      reaction_kj: null,
      unconverged: null,
    });
    assert.equal(r.pass, false);
  }
});
test('a non-zero qas_sim exit is a failed result', async () => {
  const run = async (argv) => {
    throw new SimError(argv, { code: 2, stdout: '', stderr: 'unknown reaction' });
  };
  const r = await runBarrierCheck('oh_h2', {}, run);
  assert.equal(r.pass, false);
  assert.match(r.detail, /unknown reaction/);
});
test('T28 passes only when every seed has CO2 >= 12 and H2O >= 24; CO and CH4 reported', async () => {
  const { checkT28, T28 } = await import('./phaseA1.js');
  assert.equal(T28.matrix[0].axes.scene[0], 'methane_burn_3d');
  assert.equal(T28.matrix[0].axes.seed.length, 6);
  const row = (seed, products, extra = {}) => ({
    block: 'run',
    seed,
    status: 'ok',
    overflow: 0,
    products,
    ...extra,
  });
  const good = [row('28', { CO2: 12, H2O: 24, CO: 3, CH4: 1 }), row('29', { CO2: 20, H2O: 40 })];
  const r = checkT28(good);
  assert.equal(r.pass, true);
  assert.equal(r.metrics['seed 28'], 'CO2:12 H2O:24 CO:3 CH4:1');
  assert.equal(r.metrics.seeds, '2/2');
  const bad = checkT28([...good, row('30', { CO2: 11, H2O: 30 })]);
  assert.equal(bad.pass, false);
  assert.match(bad.detail, /seed 30: FAIL CO2 11 < 12/);
  assert.equal(
    checkT28([row('28', { CO2: 24, H2O: 48 }, { status: 'error', error: 'x' })]).pass,
    false,
  );
  assert.equal(checkT28([]).pass, false);
});
test('T29 passes only when every seed has HCl >= 32; chain length and barriers reported, not gating', async () => {
  const { checkT29, checkT29Products, T29 } = await import('./phaseA1.js');
  assert.equal(T29.matrix({}, '')[0].axes.scene[0], 'h2_cl2');
  assert.equal(T29.matrix({}, '')[0].axes.seed.length, 6);
  assert.equal(T29.expected_products, 'HCl');
  const row = (seed, products, extra = {}) => ({
    block: 'run',
    seed,
    status: 'ok',
    overflow: 0,
    products,
    ...extra,
  });
  const good = [row('29', { HCl: 40, H2: 6, Cl2: 9 }), row('30', { HCl: 32 })];
  const p = checkT29Products(good);
  assert.equal(p.pass, true);
  assert.equal(p.metrics['seed 29'], 'HCl:40 H2:6 Cl2:9 chain:5');
  assert.equal(p.metrics.chain_length_mean, 4.5);
  const bad = checkT29Products([...good, row('31', { HCl: 31 })]);
  assert.equal(bad.pass, false);
  assert.match(bad.detail, /seed 31: FAIL HCl 31 < 32/);
  assert.equal(
    checkT29Products([row('29', { HCl: 64 }, { status: 'error', error: 'x' })]).pass,
    false,
  );
  assert.equal(checkT29Products([]).pass, false);
  // Out-of-band barriers (baseline 81.1 vs 32.89 ± 5.154) leave the product verdict.
  const seen = [];
  const r = await checkT29(good, { config: 'baseline' }, fakeRun(profile(81.12), seen), '');
  assert.equal(r.pass, true);
  assert.deepEqual(
    seen.map((a) => a[1]),
    ['cl_h2', 'h_cl2'],
  );
  assert.equal(r.metrics.cl_h2_barrier_kj, 81.12);
  assert.equal(r.expected['rxn.cl_h2.barrier'], '32.89 ± 5.154 kJ/mol');
  assert.ok('rxn.h_cl2.activation_energy' in r.expected);
  assert.match(r.detail, /cl_h2 barrier_kj=81\.12 .* FAIL \(reported, not gating\)/);
  assert.equal(
    (await checkT29([row('31', { HCl: 31 })], {}, fakeRun(profile(33)), '')).pass,
    false,
  );
});
