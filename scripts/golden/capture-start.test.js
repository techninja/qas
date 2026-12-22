/**
 * `capture-start.js --check` helpers: the allowed_changes rule (only
 * `baseline` cells, ids must exist) and the new-cell test of `--add-new`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedIds, isNewCell } from './capture-start.js';
import { buildManifest } from './capture-start-manifest.js';

const cell = (scene, preset) => ({ id: `${scene}__${preset}__seed+0__f300`, scene, preset });
const manifest = (allowed) => ({
  scenes: ['knallgas'],
  presets: ['baseline', 'g15-lj'],
  cells: [cell('knallgas', 'baseline'), cell('knallgas', 'g15-lj')],
  allowed_changes: allowed,
});

test('allowedIds returns the listed baseline cells and rejects other presets or unknown ids', () => {
  const b = 'knallgas__baseline__seed+0__f300';
  assert.deepEqual([...allowedIds(manifest([{ preset: 'coul-dsf', cells: [b] }]))], [b]);
  assert.equal(allowedIds(manifest([])).size, 0);
  assert.throws(
    () => allowedIds(manifest([{ preset: 'x', cells: ['knallgas__g15-lj__seed+0__f300'] }])),
    /non-baseline/,
  );
  assert.throws(
    () => allowedIds(manifest([{ preset: 'x', cells: ['nope'] }])),
    /unknown cell nope/,
  );
});

test('buildManifest keeps the complete deterministic capture coordinates', () => {
  const cells = [cell('knallgas', 'baseline')];
  const doc = buildManifest({
    n: 1,
    rejected: [],
    cells,
    scenes: ['knallgas'],
    presets: ['baseline'],
  });
  assert.equal(doc.frames, 300);
  assert.deepEqual(doc.cells, cells);
  assert.deepEqual(doc.allowed_changes, []);
  assert.match(doc.notes[0], /1-cell Matrix_Sweep/);
});

test('isNewCell is true only for presets or scenes the manifest does not list', () => {
  const m = manifest([]);
  assert.equal(isNewCell(m, cell('knallgas', 'g15-lj')), false);
  assert.equal(isNewCell(m, cell('knallgas', 'polar-1')), true);
  assert.equal(isNewCell(m, cell('ozone', 'baseline')), true);
});
