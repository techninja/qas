/**
 * Unit tests for the parity helpers. The Wasm_Build test loads the real
 * package; P3 itself (which needs the CLI) runs under `scripts/validate.js`.
 * **Validates: Requirements 8.1, 8.2, 8.3**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cliState,
  firstMismatch,
  loadWasm,
  MISSING_WASM,
  missingIds,
  runP3,
  wasmState,
} from './parity.js';

test('missingIds lists ids absent from the other catalog, in order', () => {
  assert.deepEqual(missingIds(['a', 'b', 'c'], ['c', 'a']), ['b']);
  assert.deepEqual(missingIds([], ['a']), []);
});

test('firstMismatch compares bits, so 0 and -0 differ', () => {
  const s = { positions: [1, 0], velocities: [2], elements: [3] };
  assert.equal(firstMismatch(s, structuredClone(s)), null);
  assert.deepEqual(firstMismatch(s, { ...s, positions: [1, -0] }), {
    field: 'positions',
    index: 1,
    wasm: 0,
    cli: -0,
  });
  assert.deepEqual(firstMismatch(s, { ...s, elements: [3, 4] }), {
    field: 'elements',
    index: 1,
    wasm: undefined,
    cli: 4,
  });
});

test('cliState flattens --dump-init vectors', () => {
  const d = { positions: [[1, 2, 3]], velocities: [[4, 5, 6]], elements: [7] };
  assert.deepEqual(cliState(d), { positions: [1, 2, 3], velocities: [4, 5, 6], elements: [7] });
});

test('P3 fails with the build hint when the Wasm_Build is missing', async () => {
  const r = await runP3(
    async () => {
      throw new Error('unused');
    },
    async () => null,
  );
  assert.equal(r.pass, false);
  assert.equal(r.detail, MISSING_WASM);
  assert.match(r.detail, /run `npm run build:wasm` first/);
});

test('loadWasm returns null for a directory without the package', async () => {
  assert.equal(await loadWasm('/nonexistent-wasm-dir'), null);
});

test('Wasm_Build loads in node and gives the same frame-0 state twice', async (t) => {
  const w = await loadWasm();
  if (!w) return t.skip(MISSING_WASM);
  const a = wasmState(w, 'knallgas'),
    b = wasmState(w, 'knallgas');
  assert.ok(a && a.positions.length > 0);
  assert.equal(firstMismatch(a, b), null);
  assert.equal(wasmState(w, 'no_such_scene'), null);
});
