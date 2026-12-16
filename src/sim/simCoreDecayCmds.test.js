/**
 * Command_Channel `decayScale` and the `decayLog` read (subatomic-expansion
 * task 3.2, Req 8.3, 8.9, 9.1) on the real vendored wasm: the worker sets
 * the Decay_Clock as `qas_sim --decay-scale` does, atom_builder's ³H decays
 * β⁻ to ³He⁺ at the same frame, and the read returns the CLI `DE` line bit
 * for bit. The `decayInfo` read gives the factor a scene load sets (task
 * 3.11) and the shortest-lived Decaying_Nuclide present (task 13.5). Reads
 * (`decayLog`, `decayInfo`, `ledger`) stay out of the event log.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as kernel from '../vendor/wasm-kernel/wasm_kernel.js';
import { createSimCore } from './simCore.js';
import {
  DECAY_COLUMNS,
  DECAY_FLAGS,
  DECAY_MODES,
  DECAY_READS,
  DECAY_STRIDE,
  shortestOf,
} from './simCoreDecayCmds.js';
import { BREAKUP_COLUMNS } from './simCoreBreakup.js';

const WASM = fileURLToPath(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url));
const BIN = fileURLToPath(new URL('../../wasm-kernel/target/release/qas_sim', import.meta.url));
const out = kernel.initSync({ module: readFileSync(WASM) });
const bits = (/** @type {number[]} */ v) =>
  Array.from(new BigUint64Array(Float64Array.from(v).buffer));

test('the Decay_Event layout and names follow the kernel', () => {
  assert.equal(DECAY_COLUMNS.length, DECAY_STRIDE);
  assert.deepEqual(
    [DECAY_COLUMNS[9], DECAY_COLUMNS[10], DECAY_COLUMNS[14], DECAY_COLUMNS[17], DECAY_COLUMNS[18]],
    ['mode', 'q_kev', 'first_particle', 'medium_kev', 'parent_particle'],
  );
  assert.deepEqual(DECAY_MODES.slice(0, 5), ['alpha', 'beta-', 'beta+', 'EC', 'gamma']);
  assert.equal(DECAY_MODES.length, 16);
  assert.deepEqual(Object.values(DECAY_FLAGS), [1, 2, 4, 8, 16, 32, 64, 128, 256, 512]);
  // Task 3.19: the breakup capture restates the columns it reads.
  for (const [name, k] of Object.entries(BREAKUP_COLUMNS))
    assert.equal(name === 'stride' ? DECAY_STRIDE : DECAY_COLUMNS.indexOf(name), k, name);
  assert.deepEqual(
    [DECAY_MODES[5], DECAY_MODES[9], DECAY_READS],
    ['n', 'p', ['decayLog', 'decayInfo', 'breakups']],
  );
});

test('decayInfo reads the Decay_Clock a scene load sets (task 3.11)', () => {
  const core = createSimCore(kernel, () => out.memory);
  const info = () => {
    let v;
    core.submit({ type: 'decayInfo' }, (r) => (v = r));
    return v;
  };
  const clocks = [];
  for (const id of ['atom_builder', 'tritium_decay', 'decay_chain', 'neutron_activation']) {
    core.submit({ type: 'loadScene', id, idBase: 100 });
    const { scale, shortest: s } = info();
    clocks.push([scale, s && [s.z, s.n, s.count]]);
  }
  // Task 13.5: the shortest Decaying_Nuclide present, ³H, ²¹⁰Bi (5.012 d), none before a capture.
  assert.deepEqual(clocks, [
    [1, [1, 2, 1]],
    [4.32e20, [1, 2, 48]],
    [1.33e19, [83, 127, 16]],
    [3.33e15, null],
  ]);
  core.submit({ type: 'loadScene', id: 'tritium_decay', idBase: 100 });
  core.submit({ type: 'decayScale', scale: 0 });
  const zero = info();
  assert.equal(zero.scale, 0, 'a decayScale replaces the scene clock');
  const t3 = 12.32 * 365.24219878 * 86400;
  assert.ok(Math.abs(zero.shortest.halfLifeS - t3) < 1e-3, '³H, the Detailed_Tier t½');
  assert.deepEqual(shortestOf({}), null, 'an older build');
  /** @type {string[]} */
  let logged = [];
  core.submit({ type: 'eventLog' }, (v) => (logged = v.map((/** @type {any} */ e) => e.cmd.type)));
  assert.ok(!logged.includes('decayInfo'), 'the read is not logged');
});

test('decayScale sets the Decay_Clock and decayLog reads the CLI DE line bit for bit', () => {
  const core = createSimCore(kernel, () => out.memory);
  core.submit({ type: 'loadScene', id: 'atom_builder', idBase: 900 });
  const replies = [];
  core.submit({ type: 'decayScale', scale: -1 }, (v) => replies.push(v));
  core.submit({ type: 'decayScale', scale: 1e22 }, (v) => replies.push(v));
  assert.deepEqual(replies, [
    { ok: false, scale: 1 },
    { ok: true, scale: 1e22 },
  ]);
  /** @type {number[][]} */
  const rows = [];
  while (core.st.frame < 300 && !rows.length) {
    core.submit({ type: 'step', n: 1 });
    core.submit({ type: 'decayLog' }, (v) => v.length && rows.push(v));
    core.submit({ type: 'ledger' }, () => {});
  }
  assert.equal(rows.length, 1, 'the ³H decays within 300 frames');
  const [r] = rows;
  assert.equal(r.length, DECAY_STRIDE);
  assert.deepEqual(r.slice(2, 7), [4, 1, 2, 2, 1], 'slot 4: ³H → ³He');
  // Task 3.6: one electron (the run's first particle, id 0) and an
  // antineutrino of the rest of Q, the ³He⁺ recoil kept in full.
  assert.deepEqual([DECAY_MODES[r[9]], r[10], r[13], r[14], r[17]], ['beta-', 18.59202, 1, 0, 0]);
  assert.equal(r[18], -1, 'an atom decayed, not a free particle (task 3.21)');
  assert.ok(r[15] > 0 && r[15] < 18.59202 && r[16] > 0, `ν ${r[15]} keV, recoil ${r[16]} keV`);
  /** @type {string[]} */
  let logged = [];
  core.submit({ type: 'eventLog' }, (v) => (logged = v.map((/** @type {any} */ e) => e.cmd.type)));
  assert.ok(!logged.includes('decayLog') && !logged.includes('ledger'), 'reads are not logged');
  assert.ok(logged.includes('decayScale'));
  if (!existsSync(BIN)) return;
  const frames = String(r[0] + 1);
  const cli = spawnSync(
    BIN,
    ['atom_builder', frames, '--decay-scale', '1e22', '--events', '--no-timing'],
    {
      encoding: 'utf8',
    },
  );
  assert.equal(cli.status, 0, cli.stderr);
  const de = cli.stderr.split('\n').filter((l) => l.startsWith('DE\t'));
  assert.equal(de.length, 1, cli.stderr);
  const c = de[0].split('\t').slice(1);
  const parsed = [
    ...c.slice(0, 9).map(Number),
    DECAY_MODES.indexOf(c[9]),
    ...c.slice(10).map(Number),
  ];
  assert.deepEqual(bits(parsed), bits(r));
  assert.match(cli.stderr, /^\[decay\] decay_scale=1e22 decays=1 log_overflow=0 void_ec=0$/m);
});
