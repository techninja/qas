/**
 * The bridge's element table equals the kernel's `EL_TABLE` bit for bit, so
 * the Wasm_Build and the CLI run with the same non-bonded parameters.
 * **Validates: Requirements 20.1, 20.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildElementTable, EL_STRIDE, EL_SYMBOLS } from './elementTable.js';
const SCENES_RS = new URL('../../wasm-kernel/src/scenes.rs', import.meta.url);
/** `EL_TABLE` values from scenes.rs. */
function kernelTable() {
  const src = readFileSync(SCENES_RS, 'utf8');
  const m = src.match(/pub const EL_TABLE: \[f64; (\d+)\] = \[([\s\S]*?)\];/);
  assert.ok(m, 'EL_TABLE not found');
  const vals = m[2]
    .replace(/\/\/[^\n]*/g, '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  assert.equal(vals.length, Number(m[1]));
  return vals;
}
test('element table matches EL_TABLE in scenes.rs bitwise', () => {
  const js = buildElementTable(),
    rs = kernelTable();
  assert.equal(js.length, EL_SYMBOLS.length * EL_STRIDE);
  assert.equal(rs.length, js.length);
  for (let i = 0; i < js.length; i++) {
    assert.ok(
      Object.is(js[i], rs[i]),
      `${EL_SYMBOLS[Math.floor(i / EL_STRIDE)]} col ${i % EL_STRIDE}: js=${js[i]} rs=${rs[i]}`,
    );
  }
});
test('UFF columns hold Rappé 1992 x1 and D1 (kcal/mol × 4.184)', () => {
  const t = buildElementTable(),
    row = (s) => EL_SYMBOLS.indexOf(s) * EL_STRIDE;
  // Ar4+4: x1 = 3.868 Å, D1 = 0.185 kcal/mol; O_3: 3.500 Å, 0.060; I_: 4.500 Å, 0.339.
  for (const [s, x, d] of [
    ['Ar', 386.8, 0.185],
    ['O', 350.0, 0.06],
    ['I', 450.0, 0.339],
  ]) {
    assert.equal(t[row(s) + 6], x);
    assert.ok(Math.abs(t[row(s) + 7] - d * 4.184) < 5e-5, `${s} D1`);
  }
});
test('a missing field throws', () => {
  assert.throws(() => buildElementTable({ H: {} }), /H\.epsilon missing/);
});
