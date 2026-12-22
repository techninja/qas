/** Unit tests for T66 (spin–orbit barriers against HTBH38/08 REF2). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SimError } from '../harness.js';
import { refEntry } from './baselineT3.js';
import { checkT66Reaction, runT66, T66_CONFIG, T66_REACTIONS, t66Refs, TESTS } from './phaseA4.js';
import { parsePathProfile } from '../parse.js';
/** Synthetic so-quench Path_Profile stdout. */
const profile = (r, b, e, s = 'Cl0.atom:0.000000') =>
  [
    `# reaction=${r} config=so-quench`,
    'xi_pm\te_kj\te_so_kj',
    '0\t1\t0',
    `# barrier_kj=${b} reaction_kj=${e} barrier_nr_kj=${b - 3.5} reaction_nr_kj=${e - 3.5} s_at_ts=${s}`,
  ].join('\n');
/** The REF2 values T66 compares with (kJ/mol). */
const REF2 = { oh_h2: [21.34, -67.36], cl_h2: [36.4, 12.55], o_h2: [54.81, 10.04] };
const fakeRun =
  (by, seen = []) =>
  async (argv) => (seen.push(argv), { stdout: by(argv[1]), stderr: '' });
test('T66 is a phase A target test over oh_h2, cl_h2, o_h2 with REF2 entries', () => {
  const t = TESTS.find((x) => x.id === 'T66');
  assert.equal(t.kind, 'target');
  assert.deepEqual([...T66_REACTIONS], ['oh_h2', 'cl_h2', 'o_h2']);
  for (const r of T66_REACTIONS) {
    assert.equal(refEntry(t66Refs(r).barrier).value, REF2[r][0]);
    assert.equal(refEntry(t66Refs(r).reaction).value, REF2[r][1]);
  }
});
test('T66 runs every profile under so-quench regardless of --config and passes at REF2', async () => {
  const seen = [];
  const r = await runT66(fakeRun((rx) => profile(rx, ...REF2[rx]), seen));
  assert.equal(T66_CONFIG, 'so-quench');
  assert.deepEqual(
    seen.map((a) => a.slice(-2)),
    T66_REACTIONS.map(() => ['--config', 'so-quench']),
  );
  assert.equal(r.pass, true, r.detail);
  assert.equal(r.metrics.reactions, '3/3');
  assert.equal(r.metrics.cl_h2_barrier_kj, 36.4);
  assert.equal(r.metrics.cl_h2_barrier_nr_kj, 32.9);
  assert.equal(r.metrics.cl_h2_s_at_ts, 'Cl0.atom:0');
  assert.equal(Object.keys(r.expected).length, 6);
});
test('T66 compares the full barrier, not barrier_nr_kj, and fails on either quantity', () => {
  const ref = refEntry;
  // Full barrier 83.4 (kernel-like) fails even though the reaction energy is in band.
  const far = checkT66Reaction('cl_h2', parsePathProfile(profile('cl_h2', 83.42, 12.55)), ref);
  assert.equal(far.pass, false);
  assert.match(far.detail, /barrier=83\.42 ref=36\.4 .* out; reaction=12\.55 .* ok/);
  // Barrier in band, reaction energy out of band (−67.36 ± (0.84 + 3.368)).
  const rx = checkT66Reaction('oh_h2', parsePathProfile(profile('oh_h2', 21.34, -60)), ref);
  assert.equal(rx.pass, false);
  // Missing values fail.
  assert.equal(checkT66Reaction('o_h2', parsePathProfile(''), ref).pass, false);
});
test('a non-zero qas_sim exit fails only that reaction and T66', async () => {
  const run = async (argv) => {
    if (argv[1] === 'o_h2')
      throw new SimError(argv, { code: 2, stdout: '', stderr: 'unknown reaction' });
    return { stdout: profile(argv[1], ...REF2[argv[1]]), stderr: '' };
  };
  const r = await runT66(run);
  assert.equal(r.pass, false);
  assert.equal(r.metrics.reactions, '2/3');
  assert.equal(r.metrics.o_h2_exit, 2);
  assert.match(r.detail, /o_h2: .*unknown reaction/);
});
