/** Fidelity_Report behavior tests. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadReference } from './reference.js';
import { parseArgs, referencesFor } from './fidelity.js';
import { ARGV, BASE, CAND, ITEM } from './fidelityTestData.js';
import { runReport } from './fidelityTestHarness.js';

const APPROVED = [
  '# UPGRADE_TODO',
  '',
  '## Approved Threshold Updates',
  '',
  '| Test | Key | Old | New | Reference | Maintainer |',
  '|---|---|---|---|---|---|',
  '| T2 | ke_ratio | 4.0 | 4.5 | bond.H-O.D | alice |',
  '',
].join('\n');

test('parseArgs needs --item and --candidate distinct from --baseline', () => {
  assert.deepEqual(parseArgs(ARGV), {
    item: ITEM,
    baseline: BASE,
    candidate: CAND,
    tag: null,
  });
  assert.equal(parseArgs([...ARGV, '--tag', 'wf3']).tag, 'wf3');
  assert.equal(parseArgs(['--item', 'g1', '--candidate', 'x']).baseline, 'baseline');
  assert.throws(() => parseArgs(['--item', 'g1']), /usage/);
  assert.throws(() => parseArgs(['--item', 'g1', '--candidate', 'baseline']), /must differ/);
});

test('missing reference entry stops without a verdict: no spawn, nothing written', async () => {
  // **Validates: Requirements 19.3**
  const real = loadReference();
  const doc = {
    ...real,
    entries: real.entries.filter((e) => e.id !== 'h2o.r_oh'),
  };
  assert.throws(
    () => referencesFor(doc, ITEM),
    /missing reference entry h2o\.r_oh for item bond_table/,
  );
  const r = await runReport({ doc });
  assert.match(String(r.error?.message), /^missing reference entry h2o\.r_oh for item bond_table$/);
  assert.equal(r.sidecar, null);
  assert.equal(r.writes.size, 0);
  assert.deepEqual([r.runs, r.calls.builds, r.calls.spawns], [0, 0, 0]);
  assert.ok(!r.log.some((l) => /accept|keep-baseline/.test(l)), 'no verdict logged');
});

test('Phase B item `polarity` resolves from its preset aliases and has every metric reference', () => {
  // **Validates: Requirements 2.2**
  const doc = loadReference();
  for (const alias of [
    'phase-b',
    'g15-lj',
    'g17-excl',
    'g18-cells',
    'g19-bo-dyn',
    'coul-dsf',
    'coul-ewald',
    'polar-1',
  ]) {
    const { canonical, entries } = referencesFor(doc, alias);
    assert.equal(canonical, 'polarity');
    for (const id of [
      'h2o.r_oh',
      'h2o.theta_hoh',
      'water.rdf_oo_peak',
      'water.self_diffusion',
      'ar2.r_e',
      'ar2.well_depth',
    ])
      assert.ok(
        entries.some((e) => e.id === id),
        `${alias}: ${id}`,
      );
  }
});

test('unapproved Threshold_Update keeps the baseline; the report gives the Req 19.7 details; one spawn', async () => {
  // **Validates: Requirements 19.7, 19.8, 22.30**
  const r = await runReport();
  assert.equal(r.error, null);
  const s = r.sidecar;
  assert.equal(s.realismGain, true);
  assert.equal(s.verdict, 'keep-baseline');
  assert.deepEqual(s.baselineTests.failing, ['T2']);
  assert.deepEqual(s.baselineTests.unapproved, ['T2']);
  assert.deepEqual(s.baselineTests.approvedUpdates, []);
  assert.equal(s.metrics[0].id, 'h2o.r_oh');
  assert.ok(s.metrics[0].cand < 1e-9 && s.metrics[0].base > 0.04);
  // Req 19.7: test id, old threshold, measured value, contradicting reference entry.
  assert.equal(s.failingDetails.length, 1);
  const d = s.failingDetails[0];
  assert.equal(d.test, 'T2');
  assert.deepEqual(d.oldThreshold.records, [{ key: 'ke_ratio', direction: 'max', value: 4 }]);
  assert.match(d.measured, /ke=4\.50/);
  assert.equal(d.reference.id, 'bond.H-O.D');
  assert.deepEqual(d.suggestedUpdates, [{ key: 'ke_ratio', old: 4, new: 4.5 }]);
  assert.equal(d.approved, false);
  const md = r.writes.get(join(r.dir, `${ITEM}-20240102.md`));
  assert.ok(md && r.writes.has(join(r.dir, `${ITEM}-20240102.json`)));
  assert.deepEqual(JSON.parse(r.writes.get(join(r.dir, `${ITEM}-20240102.json`))), s);
  assert.match(md, /## Verdict: \*\*keep-baseline\*\*/);
  assert.match(
    md,
    /\*\*T2\*\*: measured `bonds=30 ke=4\.50`; old threshold `[^`]+` \(ke_ratio max 4\); contradicted reference `bond\.H-O\.D` = 487\.09 kJ\/mol/,
  );
  assert.match(md, /T2\.ke_ratio 4 → 4\.5; not approved, previous threshold kept/);
  // Exactly one Matrix_Sweep: one runMatrix call, one build, one spawn, every block on both variants.
  assert.deepEqual([r.runs, r.calls.builds, r.calls.spawns], [1, 1, 1]);
  const ids = r.calls.specs[0].blocks.map((b) => b.id);
  assert.ok(
    ids.includes('M.water') &&
      ids.includes('T1.r0') &&
      !ids.some((id) => id.startsWith('T3.')) &&
      ids.includes('T6.run'),
  );
  for (const b of r.calls.specs[0].blocks) assert.deepEqual(b.axes.preset, [BASE, CAND], b.id);
});

test('an approved Threshold_Update row in UPGRADE_TODO.md lets the Realism_Gain be accepted', async () => {
  // **Validates: Requirements 19.8**
  const r = await runReport({ md: APPROVED });
  assert.equal(r.error, null);
  const s = r.sidecar;
  assert.equal(s.verdict, 'accept');
  assert.deepEqual(s.baselineTests.approvedUpdates, ['T2']);
  assert.deepEqual([s.baselineTests.failing, s.baselineTests.unapproved], [[], []]);
  assert.equal(s.failingDetails[0].approved, true);
  assert.deepEqual(s.failingDetails[0].approvals, [
    { value: 4.5, maintainer: 'alice', reference: 'bond.H-O.D' },
  ]);
  assert.match(
    r.writes.get(join(r.dir, `${ITEM}-20240102.md`)),
    /T2\.ke_ratio 4 → 4\.5; approved\./,
  );
  assert.equal(r.calls.spawns, 1);
});

test('an approval below the measured value does not count; all-passing tests accept without approval', async () => {
  // **Validates: Requirements 19.8**
  const low = await runReport({
    md: APPROVED.replace('| 4.5 |', '| 4.2 |'),
    t2Ke: 4.5,
  });
  assert.equal(low.sidecar.verdict, 'keep-baseline');
  assert.deepEqual(low.sidecar.baselineTests.unapproved, ['T2']);
  const clean = await runReport({ t2Ke: 1 });
  assert.equal(clean.sidecar.verdict, 'accept');
  assert.deepEqual(clean.sidecar.failingDetails, []);
  assert.equal(clean.sidecar.baselineTests.cand, clean.sidecar.baselineTests.base);
});
