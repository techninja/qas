/**
 * The bridge's element table equals the kernel's `EL_TABLE` bit for bit, so
 * the Wasm_Build and the CLI run with the same non-bonded parameters.
 * **Validates: Requirements 20.1, 20.2**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildElementTable, EL_STRIDE, EL_SYMBOLS } from './elementTable.js';
import { EL_SYMBOLS as WORKER_SYMBOLS, KERNEL_SYMBOLS } from './simCoreReads.js';
import { ELEMENTS } from '#data/elements.js';
import { splatElement } from '#sim/splat/splatElements.js';
import { densityFit } from '#sim/splat/orbitalFitLookup.js';
import { DENSITY_FITS } from '#sim/splat/orbitalFits.js';
import { sigmaOf } from '#utils/audioEventsContact.js';
import { elementVoice } from '#utils/audioElement.js';
const SCENES_RS = new URL('../../wasm-kernel/src/scenes.rs', import.meta.url);
/** Kernel element count (`N_ELEMENTS` in types.rs). */
const N_ELEMENTS = 21;
/** `EL_TABLE` values from scenes.rs (`N_ELEMENTS` rows). */
function kernelTable() {
  const src = readFileSync(SCENES_RS, 'utf8');
  const m = src.match(/pub const EL_TABLE: \[f64; N_ELEMENTS \* EL_STRIDE\] = \[([\s\S]*?)\];/);
  assert.ok(m, 'EL_TABLE not found');
  const vals = m[1]
    .replace(/\/\/[^\n]*/g, '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  assert.equal(vals.length, N_ELEMENTS * EL_STRIDE);
  return vals;
}
// The browser sends its 16 palette elements; the kernel's rows 16–20 (He Li
// Be B Ne, non-bonding, subatomic task 1.4) are filled from EL_TABLE at load.
test('element table matches the first 16 EL_TABLE rows in scenes.rs bitwise', () => {
  const js = buildElementTable(),
    rs = kernelTable().slice(0, 16 * EL_STRIDE);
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
// Subatomic task 1.4: the kernel appends He Li Be B Ne at 16–20; the page keeps
// its 16 force-field elements (Element_Palette, fits), so a kernel
// index 16–20 takes the existing unknown-index fallbacks instead of crashing.
test('the page keeps the first 16 kernel elements; indices 16–20 fall back', () => {
  const rs = readFileSync(new URL('../../wasm-kernel/src/layout.rs', import.meta.url), 'utf8');
  const m = rs.match(/pub const EL_SYMS: &\[&str\] = &\[([^\]]*)\]/);
  const kernel = [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]);
  assert.equal(kernel.length, N_ELEMENTS);
  assert.deepEqual(kernel.slice(0, 16), EL_SYMBOLS);
  assert.deepEqual(kernel.slice(16), ['He', 'Li', 'Be', 'B', 'Ne']);
  assert.deepEqual(WORKER_SYMBOLS, EL_SYMBOLS);
  assert.deepEqual(KERNEL_SYMBOLS, kernel, 'Product_Counts name every kernel index (task 1.14)');
  assert.deepEqual(Object.keys(ELEMENTS), EL_SYMBOLS);
  const sigmaMax = Math.max(...EL_SYMBOLS.map((_, e) => sigmaOf(e)));
  for (let e = 16; e < N_ELEMENTS; e++) {
    assert.equal(splatElement(e), null, `splat element ${e}`);
    assert.equal(sigmaOf(e), sigmaMax, `contact σ ${e}`);
    assert.equal(elementVoice(e), null, `Element_Note ${e}`);
    // Their Density_Mode fits are the extension's (task 11.10), not the committed set's.
    assert.ok(
      densityFit(kernel[e]) && !(kernel[e] in DENSITY_FITS),
      `Density_Mode fit ${kernel[e]}`,
    );
  }
});
