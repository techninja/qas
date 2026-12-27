/**
 * The Interaction_Log readers of the parity scripts (subatomic-expansion
 * task 3.9): the CLI `IX` line, the flat kernel read, the first difference,
 * and the leg comparison that carries it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cliInteracts, interactMismatch, interactRows } from './interact.js';
import { compMismatch } from './compareComp.js';
import {
  INTERACT_COLUMNS,
  INTERACT_STRIDE,
  INTERACT_TYPES,
  PARTICLE_READS,
} from '../../src/sim/simCoreParticleCmds.js';

// An α (kind 3, id 4) ionises the H in slot 2 at 0.43 pm: W 2.743 keV, IE
// 13.6 eV, δ electron 5 with 2.729 keV, recoil 9.3e-9 keV.
const row = [0, 1, 4, 3, 2, 1, 0, 0.4293, 2.743, 0.0135984, 5, 2.729, 9.27e-9, 0, 0];
const ix =
  'IX\t0\tionization\t4\t3\t2\t1\t0\t4.293e-1\t2.743e0\t1.35984e-2\t5\t2.729e0\t9.27e-9\t0e0\t0';

test('the IX line reads back to the kernel row and a difference names its column', () => {
  assert.equal(INTERACT_STRIDE, 15);
  assert.equal(INTERACT_COLUMNS.length, INTERACT_STRIDE);
  assert.deepEqual(INTERACT_TYPES.slice(1), [
    'ionization',
    'capture',
    'detachment',
    'guard',
    'photoelectric',
    'compton',
    'annihilation',
  ]);
  assert.ok(PARTICLE_READS.includes('interactLog'), 'the read is not logged');
  const err = ['A\t1\t0\tH', ix, 'HASH\t00ff'].join('\n');
  assert.deepEqual(cliInteracts(err), [row]);
  assert.deepEqual(interactRows(Float64Array.from([...row, ...row])), [row, row]);
  assert.deepEqual(interactRows(undefined), [], 'an older build has no log');
  assert.equal(interactMismatch([row], err), null);
  const off = [[...row.slice(0, 8), 2.7, ...row.slice(9)]];
  assert.equal(
    interactMismatch(off, err),
    'interaction row 0 (1 vs 1 rows) deposit_kev: 2.7 ≠ CLI 2.743',
  );
  assert.match(interactMismatch([], err), /^interaction row 0 \(0 vs 1 rows\)/);
  const leg = { comp: [[0, 1, 0, 1, 0, 0]], events: [], rejections: [], interacts: off };
  const cli = `A\t1\t0\tH\t0\t0\t0\t0\t0\t0\t0\t1\t0\t1\t0\t1H\t0\n${ix}`;
  assert.match(compMismatch(leg, cli), /^interaction row 0 .* deposit_kev/);
  assert.equal(compMismatch({ ...leg, interacts: [row] }, cli), null);
});
