/**
 * Unit tests for the T15/T16 checks on synthetic Matrix_Rows, and for their
 * block declarations. **Validates: Requirements 11.6, 11.7, 22.29**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../registry.js';
import { checkT15, checkT16, register } from './thermo.js';

const row = (o) => ({ block: 'x', status: 'ok', overflow: 0, ...o });

test('T15 passes at and below 2% relative drift, fails above', () => {
  assert.equal(checkT15([row({ etot_drift_max: 0.005, etot0_kj: -13492.8 })]).pass, true);
  assert.equal(checkT15([row({ etot_drift_max: 0.02 })]).pass, true);
  const r = checkT15([row({ etot_drift_max: 0.0201 })]);
  assert.equal(r.pass, false);
  assert.equal(r.metrics.etot_drift_max, 0.0201);
});

test('T15 fails on missing drift, overflow, or wrong row count', () => {
  assert.equal(checkT15([row({ etot_drift_max: null })]).pass, false);
  assert.match(checkT15([row({ etot_drift_max: 0.001, overflow: 3 })]).detail, /overflow=3/);
  assert.equal(checkT15([]).pass, false);
  assert.equal(checkT15([row({ etot_drift_max: 0 }), row({ etot_drift_max: 0 })]).pass, false);
});

test('T16 passes within ±15% of 298 K, fails outside', () => {
  assert.equal(checkT16([row({ t_mean_k: 298 })]).pass, true);
  assert.equal(checkT16([row({ t_mean_k: 253.4 })]).pass, true);
  assert.equal(checkT16([row({ t_mean_k: 342.6 })]).pass, true);
  assert.equal(checkT16([row({ t_mean_k: 253 })]).pass, false);
  assert.equal(checkT16([row({ t_mean_k: 343 })]).pass, false);
  assert.equal(checkT16([row({ t_mean_k: '' })]).pass, false);
  assert.equal(checkT16([row({ t_mean_k: 298, overflow: 1 })]).pass, false);
});

test('T15/T16 register as target matrix tests with the spec blocks', () => {
  const reg = createRegistry();
  register(reg);
  const t15 = reg.get('T15'),
    t16 = reg.get('T16');
  assert.equal(t15.kind, 'target');
  assert.equal(t16.kind, 'target');
  assert.deepEqual(t15.matrix[0].axes, { scene: ['water_cluster'], frames: [1000], gamma: [0] });
  assert.deepEqual(t16.matrix[0].axes, { scene: ['water_cluster'], frames: [600], bath: [298] });
  assert.deepEqual(t16.matrix[0].obs_window, [200, 600]);
});
