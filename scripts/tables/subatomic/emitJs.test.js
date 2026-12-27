/**
 * The page copy of the Nuclide_Table (subatomic-expansion task 1.13, Req
 * 7.4): `src/data/nuclides.js` is exactly `emitJs` of the committed JSON
 * (as `check.js` asserts in the spec stage), and its rows carry each
 * entry's id, Z, N, isomer, half-life and decay modes.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emitJs, JS_PATH } from './emitJs.js';
import { JSON_PATH } from './sources.js';
import { COL, NUCLIDES } from '#data/nuclides.js';

const doc = JSON.parse(readFileSync(JSON_PATH, 'utf8'));

test('src/data/nuclides.js is the generated projection of the JSON', () => {
  assert.equal(readFileSync(JS_PATH, 'utf8'), emitJs(doc));
});

test('each row matches its Nuclide_Table entry', () => {
  assert.equal(NUCLIDES.length, doc.nuclides.length);
  doc.nuclides.forEach((e, k) => {
    const r = NUCLIDES[k];
    assert.deepEqual([r[COL.ID], r[COL.Z], r[COL.N], r[COL.ISOMER]], [e.id, e.z, e.n, e.isomer]);
    const hl = e.stable ? null : `${e.half_life.value} ${e.half_life.unit}`;
    assert.equal(r[COL.HALF_LIFE], hl, e.id);
    const modes = r[COL.MODES];
    // ¹²⁸Te (task 3.33) lists its unmodelled 2β⁻ after the modes, for the Inspector.
    const all = [...e.modes, ...(e.unmodelled_modes ?? [])];
    assert.equal(modes.length, 2 * all.length, e.id);
    all.forEach((m, i) => {
      assert.equal(modes[2 * i], m.mode, e.id);
      assert.ok(Math.abs(modes[2 * i + 1] - m.branch) <= 5e-4 * m.branch, `${e.id} ${m.mode}`);
    });
  });
});

test('the most abundant isotope of each element with a natural abundance is marked once', () => {
  const top = NUCLIDES.filter((r) => r[COL.TOP] === 1).map((r) => r[COL.ID]);
  const withAbundance = new Set(doc.nuclides.filter((e) => e.abundance > 0).map((e) => e.z));
  assert.equal(top.length, withAbundance.size);
  assert.ok(
    ['H-1', 'O-16', 'Cl-35', 'Br-79', 'Na-23', 'Fe-56', 'Pb-206'].every((id) => top.includes(id)),
  );
  assert.ok(!top.includes('H-2') && !top.includes('Po-210'), 'D and Po are not the natural mix');
});

test('the text is small and prettier-stable: every line within 100 columns', () => {
  const text = emitJs(doc);
  assert.ok(text.split('\n').length <= 150);
  assert.ok(text.split('\n').every((l) => l.length <= 100));
});
