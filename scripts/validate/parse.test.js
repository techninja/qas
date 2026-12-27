/** Unit tests for the qas_sim output parsers. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAtoms,
  parseBondSummary,
  parseBondTypes,
  parseMolecules,
  parsePathProfile,
  parseTSV,
  parseTransitions,
} from './parse.js';

test('parseTSV skips # lines and keys rows by header', () => {
  const rows = parseTSV('# scene\nframe\tbonds\n1\t30\n2\t29\n');
  assert.deepEqual(rows, [
    { frame: '1', bonds: '30' },
    { frame: '2', bonds: '29' },
  ]);
  assert.deepEqual(parseTSV('frame\tbonds\n'), []);
});

test('parseAtoms reads A lines and filters by frame', () => {
  const err = 'noise\nA\t1\t0\tH\t1\t2\t3\t4\t5\nA\t2\t1\tO\t6\t7\t8\t9\t10\n';
  assert.deepEqual(parseAtoms(err, 2), [
    { frame: 2, i: 1, sym: 'O', x: 6, y: 7, z: 8, vx: 9, vy: 10 },
  ]);
  assert.equal(parseAtoms(err).length, 2);
});

test('parseBondSummary and parseBondTypes read the stderr summaries', () => {
  assert.deepEqual(parseBondSummary('x\n  bonds  OO:6 HO:10\n'), { OO: 6, HO: 10 });
  assert.deepEqual(parseBondSummary('none'), {});
  assert.deepEqual(parseBondTypes('bond types = OH:3 OO:3 HH:0'), { oh: 3, oo: 3, hh: 0 });
  assert.equal(parseBondTypes(''), null);
});

test('parseTransitions reads TR\\tframe\\ti\\tj\\tbo and skips malformed lines', () => {
  const err = [
    'TR\t5\t0\t3\t0.42',
    'TR\t6\t1\t2\t0.9',
    'TR\t6\tx\t2\t0.9',
    'TR\t6\t1\t2',
    'A\t6\t0\tH',
  ].join('\n');
  assert.deepEqual(parseTransitions(err), [
    { frame: 5, i: 0, j: 3, bo: 0.42 },
    { frame: 6, i: 1, j: 2, bo: 0.9 },
  ]);
  assert.deepEqual(parseTransitions(err, 5), [{ frame: 5, i: 0, j: 3, bo: 0.42 }]);
  assert.deepEqual(parseTransitions(''), []);
});

test('parseMolecules reads the --molecules formula line', () => {
  const err = '  bonds  HO:8\n  molecules  H2:1 H2O:4 O2:1\nHASH\t00\n';
  assert.deepEqual(parseMolecules(err), { H2: 1, H2O: 4, O2: 1 });
  assert.deepEqual(parseMolecules('  molecules  -\n'), {});
  assert.equal(parseMolecules('  bonds  HO:8\n'), null);
});

test('parsePathProfile reads the # summary lines and the xi table', () => {
  const out = [
    '# reaction=oh_h2 label=OH+H2->H2O+H config=baseline atoms=O,H,H,H dxi=2',
    '# e_reactant_kj=-919.09 e_product_kj=-1012.39 unconverged=1',
    'xi_pm\te_kj\tr_ab',
    '-250.0\t-919.07\t324.0',
    '250.0\t-1012.39\t96.6',
    '# barrier_kj=27.998008 reaction_kj=-93.303589',
  ].join('\n');
  const p = parsePathProfile(out);
  assert.equal(p.reaction, 'oh_h2');
  assert.equal(p.barrier, 27.998008);
  assert.equal(p.barrier_nr_kj, null);
  assert.equal(p.reaction_kj, -93.303589);
  assert.equal(p.unconverged, 1);
  assert.deepEqual(p.rows[1], { xi_pm: 250, e_kj: -1012.39, r_ab: 96.6 });
  const so = parsePathProfile('# barrier_kj=21.3 barrier_nr_kj=20.4 reaction_kj=-67\n');
  assert.equal(so.barrier, 20.4);
  assert.equal(so.barrier_kj, 21.3);
  assert.equal(so.reaction_nr_kj, null);
  assert.equal(so.s_at_ts, null);
  assert.equal(parsePathProfile('').barrier, null);
});
test('parsePathProfile reads reaction_nr_kj and the s_at_ts centre map', () => {
  const p = parsePathProfile(
    '# barrier_kj=83.42 reaction_kj=4 barrier_nr_kj=79.90 reaction_nr_kj=0.4816 s_at_ts=Cl0.atom:0.000000,O1.oh:0.25\n',
  );
  assert.equal(p.reaction_nr_kj, 0.4816);
  assert.deepEqual(p.s_at_ts, { 'Cl0.atom': 0, 'O1.oh': 0.25 });
  assert.equal(p.barrier, 79.9);
});
