/**
 * Unit tests of the Sweep_Runner (Req 22.26, 22.27): output paths, names,
 * argument parsing, single CLI build per process, exit-code passthrough, and
 * CSV/JSONL Matrix_Row parsing. No real cargo or qas_sim runs; the fixture
 * pair in `fixtures/` was generated once with
 * `npm run sweep -- --name fixture --matrix scene=knallgas preset=baseline seed=+0,+1 frames=5 --no-timing`.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_NAME,
  SWEEPS_DIR,
  outputPaths,
  parseCellCount,
  parseCsv,
  parseCsvRecords,
  parseJsonl,
  parseProducts,
  parseSweepArgs,
  sweepName,
  timestamp,
} from './parse.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FIXTURE_CSV = join(HERE, 'fixtures', 'fixture.csv');
const FIXTURE_JSONL = join(HERE, 'fixtures', 'fixture.jsonl');
const DATE = new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 678));

describe('output paths', () => {
  it('formats the UTC timestamp as YYYYMMDDTHHMMSSZ', () => {
    assert.equal(timestamp(DATE), '20260102T030405Z');
    assert.match(timestamp(new Date()), /^\d{8}T\d{6}Z$/);
  });

  it('builds <dir>/<name>-<ts>.{csv,jsonl,matrix.json}', () => {
    const p = outputPaths('knall', DATE, '/out');
    assert.deepEqual(p, {
      prefix: '/out/knall-20260102T030405Z',
      csvPath: '/out/knall-20260102T030405Z.csv',
      jsonlPath: '/out/knall-20260102T030405Z.jsonl',
      matrixPath: '/out/knall-20260102T030405Z.matrix.json',
    });
  });

  it('defaults to .check/sweeps/', () => {
    assert.ok(SWEEPS_DIR.endsWith(join('.check', 'sweeps')));
    assert.equal(outputPaths('a', DATE).csvPath, join(SWEEPS_DIR, 'a-20260102T030405Z.csv'));
  });
});

describe('sweep name', () => {
  it('prefers --name, then the matrix file stem, then "matrix"', () => {
    assert.equal(sweepName({ name: 'n1', matrixFile: 'x/y.json' }), 'n1');
    assert.equal(
      sweepName({ name: null, matrixFile: 'specs/knallgas_grid.json' }),
      'knallgas_grid',
    );
    assert.equal(sweepName({ name: null, matrixFile: null }), DEFAULT_NAME);
    assert.equal(DEFAULT_NAME, 'matrix');
  });

  it('sanitises an unsafe matrix file stem', () => {
    assert.equal(sweepName({ matrixFile: 'a b$c.json' }), 'a-b-c');
    assert.equal(sweepName({ matrixFile: '.hidden.json' }), 'hidden');
    assert.equal(sweepName({ matrixFile: '...json' }), DEFAULT_NAME);
  });
});

describe('parseSweepArgs', () => {
  it('consumes --name and forwards the rest', () => {
    const r = parseSweepArgs(['--name', 'k', '--matrix', 'scene=knallgas', '--no-timing']);
    assert.deepEqual(r, {
      name: 'k',
      matrixFile: null,
      args: ['--matrix', 'scene=knallgas', '--no-timing'],
      error: null,
    });
  });

  it('names the sweep after --matrix-file and forwards it', () => {
    const r = parseSweepArgs(['--matrix-file', 'grids/water.json']);
    assert.equal(r.error, null);
    assert.equal(r.name, 'water');
    assert.equal(r.matrixFile, 'grids/water.json');
    assert.deepEqual(r.args, ['--matrix-file', 'grids/water.json']);
  });

  it('defaults the name to "matrix"', () => {
    assert.equal(parseSweepArgs(['--matrix', 'seed=1']).name, 'matrix');
  });

  it('rejects --matrix-out, an unsafe or missing --name, and no matrix', () => {
    assert.match(
      parseSweepArgs(['--matrix', 'a=1', '--matrix-out', 'x']).error ?? '',
      /--matrix-out/,
    );
    assert.match(parseSweepArgs(['--matrix', 'a=1', '--matrix-out=x']).error ?? '', /--matrix-out/);
    assert.match(parseSweepArgs(['--name', '../evil', '--matrix', 'a=1']).error ?? '', /--name/);
    assert.match(parseSweepArgs(['--name', 'a/b', '--matrix', 'a=1']).error ?? '', /--name/);
    assert.match(parseSweepArgs(['--matrix', 'a=1', '--name']).error ?? '', /needs a value/);
    assert.match(parseSweepArgs(['--no-timing']).error ?? '', /--matrix/);
  });
});

describe('parseCellCount', () => {
  it('reads the matrix cells= line', () => {
    assert.equal(parseCellCount('warning: x\nmatrix cells=12 cap=512 blocks=1\n'), 12);
    assert.equal(parseCellCount('nothing here'), null);
  });
});

describe('CSV/JSONL parsing', () => {
  it('parses the fixture CSV into the same rows as the fixture JSONL', () => {
    const csv = parseCsv(readFileSync(FIXTURE_CSV, 'utf8'));
    const jsonl = parseJsonl(readFileSync(FIXTURE_JSONL, 'utf8'));
    assert.equal(jsonl.length, 2);
    assert.deepEqual(csv, jsonl);
    const [r0, r1] = csv;
    assert.equal(r0.scene, 'knallgas');
    assert.equal(r0.preset, 'baseline');
    assert.deepEqual(r0.coords, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(r1.coords, [0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
    assert.equal(r1.seed, r0.seed + 1);
    assert.equal(r0.frames, 5);
    assert.equal(r0.spark_fired, false);
    assert.equal(r0.spark, null);
    assert.match(r0.state_hash, /^[0-9a-f]{16}$/);
    assert.equal(typeof r0.products, 'object');
  });

  it('handles quoted commas, doubled quotes, and line breaks', () => {
    const text = 'a,b,c\r\n"x,y","say ""hi""","line1\nline2"\n,"",plain\n';
    assert.deepEqual(parseCsvRecords(text), [
      ['a', 'b', 'c'],
      ['x,y', 'say "hi"', 'line1\nline2'],
      ['', '', 'plain'],
    ]);
  });

  it('types a hand-written row like the JSONL shape', () => {
    const text = [
      'block,cell,i_block,i_seed,scene,seed,spark_fired,state_hash,status,error,bonds.H-O,formed.H-O,products',
      'b,3,1,2,knallgas,7,true,00000000000000ff,error,"bad, ""very"" bad\nindeed",2,,H2O:2;H2:1',
    ].join('\n');
    const [row] = parseCsv(text);
    assert.deepEqual(row, {
      block: 'b',
      cell: 3,
      coords: [1, null, null, 2, null, null, null, null, null, null],
      scene: 'knallgas',
      seed: 7,
      spark_fired: true,
      state_hash: '00000000000000ff',
      status: 'error',
      error: 'bad, "very" bad\nindeed',
      bonds: { 'H-O': 2 },
      formed: {},
      broken: {},
      products: { H2O: 2, H2: 1 },
    });
  });

  it('rejects malformed CSV and JSONL', () => {
    assert.throws(() => parseCsvRecords('"open'), /unterminated/);
    assert.throws(() => parseCsvRecords('a"b'), /stray quote/);
    assert.throws(() => parseCsvRecords('"a"b'), /after closing quote/);
    assert.throws(() => parseCsv('a,b\n1\n'), /1 fields for 2 columns/);
    assert.throws(() => parseJsonl('{}\n{bad'), /jsonl line 2/);
    assert.deepEqual(parseCsv(''), []);
  });

  it('parses products', () => {
    assert.deepEqual(parseProducts(''), {});
    assert.deepEqual(parseProducts('H2:8;O2:4'), { H2: 8, O2: 4 });
    assert.throws(() => parseProducts('H2'), /bad item/);
  });
});

describe('scripts/sweep.js', () => {
  it('exits 1 with a message on bad arguments, before building', () => {
    const r = spawnSync(process.execPath, [join(HERE, '..', 'sweep.js'), '--no-timing'], {
      encoding: 'utf8',
    });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--matrix/);
  });
});
