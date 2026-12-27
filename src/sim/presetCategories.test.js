/**
 * Preset categories of the selector: `baseline` unlabelled, reference and
 * legacy presets diagnostic, the rest experimental, and no stale names.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIAGNOSTIC, groupPresets, presetCategory } from './presetCategories.js';
const CONFIG_RS = new URL('../../wasm-kernel/src/physics/config.rs', import.meta.url);
/** Every `name: "…"` in the kernel's preset source (a superset of the selector list). */
const KERNEL = [
  ...new Set([...readFileSync(CONFIG_RS, 'utf8').matchAll(/\bname: "([^"]+)"/g)].map((m) => m[1])),
];
test('the kernel source lists baseline and the presets the map names', () => {
  assert.ok(KERNEL.includes('baseline'));
  assert.ok(KERNEL.length > 50, `found ${KERNEL.length} presets`);
  for (const n of DIAGNOSTIC) assert.ok(KERNEL.includes(n), `${n} is not a kernel preset`);
});
test('baseline is the default; baseline-pre-*, diag-*, qeq-* and legacy are diagnostic; others experimental', () => {
  assert.equal(presetCategory('baseline'), 'default');
  for (const n of KERNEL.filter((k) => /^(baseline-pre-|diag-|qeq-|legacy-)/.test(k)))
    assert.equal(presetCategory(n), 'diagnostic', n);
  for (const n of ['leps-cons', 'val-pi', 'coul-ewald', 'water-fix', 'a-future-preset'])
    assert.equal(presetCategory(n), 'experimental', n);
});
test('groupPresets partitions the presets once, baseline unlabelled and first', () => {
  const groups = groupPresets(KERNEL);
  assert.deepEqual(
    groups.map((g) => [g.category, g.label]),
    [
      ['default', ''],
      ['experimental', 'Experimental'],
      ['diagnostic', 'Diagnostic'],
    ],
  );
  assert.deepEqual(groups[0].names, ['baseline']);
  assert.deepEqual(groups.flatMap((g) => g.names).sort(), [...KERNEL].sort());
  assert.deepEqual(
    groupPresets(['baseline']).map((g) => g.category),
    ['default'],
  );
  assert.deepEqual(groupPresets([]), []);
});
