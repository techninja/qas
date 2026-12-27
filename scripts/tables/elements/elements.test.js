/**
 * Element_Display_Record generator (subatomic-expansion task 11.7): the Jmol
 * `PAL.argbsCpk` reader, the committed CSVs and the record rules. Every Z
 * 1–118 gets the kernel's symbol, its IUPAC name and its Pyykkö–Atsumi
 * radius; Jmol's colour where it has one, else the Unsupported_Fallback grey
 * with the note "no standard colour"; and the committed modules are what the
 * emitter writes from them (`check.js` also compares them with the cache).
 * **Validates: Requirements 28.1, 28.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COL, ELEMENTS_ALL, SOURCES } from '#data/elementsAll.js';
import { SYMBOLS } from '#sim/nuclideFormat.js';
import { emitModules } from './emit.js';
import { parsePal, readCsv } from './parse.js';
import { readFullTier, withPlacement } from './placement.js';
import { assemble } from './records.js';
import { NAMES_CSV, OUT, RADII_CSV } from './sources.js';

const PAL = `
  public final static int[] argbsCpkRasmol = { 0x00FF1493 + (0 << 24), // Xx 0
  };
  public final static int[] argbsCpk = { 0xFFFF1493, // Xx 0
      0xFFFFFFFF, // H  1
      0xFFD9FFFF, // He 2
  };`;
const text = (/** @type {string} */ p) => readFileSync(p, 'utf8');

test('PAL.java: argbsCpk in order, the dummy atom skipped, other tables ignored', () => {
  assert.deepEqual(parsePal(PAL), [
    { z: 1, symbol: 'H', color: '#ffffff' },
    { z: 2, symbol: 'He', color: '#d9ffff' },
  ]);
  assert.throws(() => parsePal(PAL.replace('// He 2', '// He 3')), /entry 2 is labelled 3/);
  assert.throws(() => parsePal(PAL.replace('0xFFD9FFFF', '0x80D9FFFF')), /alpha 80/);
  assert.throws(() => parsePal('int[] argbs = {};'), /no `int\[\] argbsCpk/);
  const csv = readCsv('# a source\n\nZ,symbol\n1, H\n');
  assert.deepEqual(csv, { comments: ['a source'], header: ['Z', 'symbol'], rows: [['1', 'H']] });
});

test('118 records: kernel symbols, IUPAC names, radii, Jmol colours or the grey note', () => {
  const colors = ELEMENTS_ALL.filter((r) => r[COL.NOTE] === undefined).map((r) => ({
    z: r[COL.Z],
    symbol: r[COL.SYMBOL],
    color: r[COL.COLOR],
  }));
  const src = { radiiText: text(RADII_CSV), namesText: text(NAMES_CSV) };
  const { records, errors } = assemble({ colors, ...src });
  assert.deepEqual(errors, []);
  assert.deepEqual(
    records.map((r) => r.symbol),
    SYMBOLS.slice(1),
  );
  const xe = records[53];
  assert.deepEqual([xe.name, xe.color, xe.radiusPm, xe.note], ['Xenon', '#429eb0', 131, null]);
  assert.deepEqual(
    records.filter((r) => r.note).map((r) => [r.z, r.color, r.note]),
    Array.from({ length: 9 }, (_, k) => [110 + k, '#94a3b8', 'no standard colour']),
  );
  assert.deepEqual(
    ['Aluminium', 'Caesium', 'Sulfur'],
    [12, 54, 15].map((i) => records[i].name),
  );
  const placed = withPlacement(records, readFullTier());
  assert.deepEqual(placed.errors, []);
  const out = emitModules(placed.records, SOURCES.color);
  for (const k of /** @type {const} */ (['index', 'p1to5', 'p6to7']))
    assert.equal(out[k], text(OUT[k]), `${k}: the committed module is the emitter's`);
  // A wrong symbol or a missing row is reported, not written.
  const bad = assemble({ colors, ...src, namesText: src.namesText.replace('54,Xe,', '54,Xx,') });
  assert.match(bad.errors.join('\n'), /row 54 is 54,Xx/);
  const short = assemble({
    colors,
    ...src,
    radiiText: src.radiiText.replace(/\n118,Og,157\n/, '\n'),
  });
  assert.match(short.errors.join('\n'), /117 rows/);
});
