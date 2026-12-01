/**
 * Tests for the Fidelity_Report generator (`fidelity.js`, Req 19.3, 19.7,
 * 19.8, 22.30).
 *
 * `main` runs against the real `runMatrix` (`scripts/sweep/run.js`) with a
 * stub CLI_Harness: `runSim` reads `--matrix-file`, writes one synthetic
 * JSONL row per Matrix_Cell into the `--matrix-out` prefix (in a temp dir),
 * and counts its spawns. Reports go to an in-memory `write`, never to
 * `docs/fidelity/`.
 *
 * Synthetic rows (item `bond_table`, Realism_Metric `h2o.r_oh` = 95.78 pm):
 * the baseline variant measures r_OH = 100 pm, the candidate 95.78 pm, so the
 * candidate has a Realism_Gain. Every Baseline_Test passes under both
 * variants except T2 under the candidate (ke_ratio 4.5 > 4.0), unless
 * `t2Ke` says otherwise.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runMatrix } from '../sweep/run.js';
import { loadReference } from './reference.js';
import { main, parseArgs, referencesFor } from './fidelity.js';
import { fidelitySpec } from './fidelityPlan.js';
import { casesFor } from './tests/baseline.js';
import { activeExperiments } from './tests/experiments.js';
import { APPROVED_540, NO_APPROVALS } from './tests/approvalFixture.js';
import { createRegistry } from './registry.js';
import { block } from './matrixTests.js';
import { budgetCheck, phaseBlockers } from './fidelityGate.js';

const ITEM = 'bond_table',
  // The pre-24.8 baseline: `cand-x` (no overrides) has the same pair table.
  BASE = 'baseline-pre-wf3',
  CAND = 'cand-x';
const ARGV = ['--item', ITEM, '--baseline', BASE, '--candidate', CAND];
const NOW = new Date('2024-01-02T03:04:05Z');
const RT = 0.0083144626 * 298;
const DEG = Math.PI / 180;

/** Cartesian product of axis value lists, as `{axis: value}` cells. */
const cells = (/** @type {Record<string, unknown[]>} */ axes) =>
  Object.entries(axes).reduce(
    (acc, [k, vs]) => acc.flatMap((c) => vs.map((v) => ({ ...c, [k]: v }))),
    [{}],
  );
/** One-row frame TSV. */
const tsv = (frame, { bonds = 30, ke = 1, broken = false } = {}) =>
  `frame\tke\tke_target\tke_ratio\tbonds\tbond_log\n${frame}\t1\t1\t${ke}\t${bonds}\t${broken ? 'BROKEN 0-1' : ''}\n`;
/** `--atoms` lines at `frame`. @param {[string, number, number, number, number, number][]} atoms */
const atomLines = (frame, atoms) =>
  atoms
    .map(([s, x, y, z, vx, vy], i) => `A\t${frame}\t${i}\t${s}\t${x}\t${y}\t${z}\t${vx}\t${vy}`)
    .join('\n');
/** One H–O–H triplet at 104.5° with KE ratio 1 per atom. */
const water = () => {
  const vh = Math.sqrt((2 * RT) / 1.008),
    vo = Math.sqrt((2 * RT) / 15.999),
    r = 95.8,
    a = 104.5 * DEG;
  return [
    ['H', r, 0, 0, vh, 0],
    ['O', 0, 0, 0, vo, 0],
    ['H', r * Math.cos(a), r * Math.sin(a), 0, vh, 0],
  ];
};
/** CH4 with tetrahedral H (109.47°). */
const methane = () => [
  ['C', 0, 0, 0, 0, 0],
  ...[
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ].map(([x, y, z]) => ['H', 63 * x, 63 * y, 63 * z, 0, 0]),
];

/**
 * Synthetic output of one cell: `test` is the wire block's test id, `blk` the block id.
 * @param {string} test @param {string} blk @param {Record<string, any>} c @param {{ t2Ke: number }} o
 */
function cellRow(test, blk, c, o) {
  // `--phase` blocks: Seed_Sweep rows reuse the Baseline_Test rows (experiments get none).
  if (test === 'SEED') {
    try {
      return cellRow(blk, 'seed', c, o);
    } catch {
      return {};
    }
  }
  if (test.startsWith('phase_')) return { value: c.preset === CAND ? 2 : 1 };
  const cand = c.preset === CAND,
    out = (stdout, stderr = '') => ({ output: { stdout, stderr } });
  switch (test) {
    case 'M': {
      const r = cand ? 95.78 : 100;
      return {
        atoms: {
          final: [
            { i: 0, el: 'H', x: 500 + r, y: 500, z: 500 },
            { i: 1, el: 'O', x: 500, y: 500, z: 500 },
            { i: 2, el: 'H', x: 500, y: 500 + r, z: 500 },
          ],
        },
        bond_list: [
          { i: 0, j: 1 },
          { i: 1, j: 2 },
        ],
      };
    }
    case 'T1':
      return out(tsv(c.frames));
    case 'T2':
      return out(tsv(c.frames, { ke: cand ? o.t2Ke : 1 }));
    case 'T4':
      return out(tsv(c.frames, { bonds: 12 }));
    case 'T5':
      return out('', '  bond types = OH:4 OO:0 HH:0\n');
    case 'T7':
    case 'T8':
      return out(tsv(c.frames), atomLines(c.frames, water()));
    case 'T9':
      return out('', '  bonds  FH:2 FF:0\n');
    case 'T10':
      return out(tsv(c.frames), atomLines(c.frames, methane()));
    case 'T11':
      return out('', '  bonds  OO:6 HO:9\n');
    case 'T6':
      return { bonds: { 'H-O': 30 }, overflow: 0 };
    default:
      throw new Error(`no synthetic rows for ${test}.${blk}`);
  }
}

/** Stub CLI_Harness that counts builds and spawns and writes synthetic rows. */
function stubCli(o) {
  const calls = { builds: 0, spawns: 0, specs: /** @type {any[]} */ ([]) };
  const cli = {
    buildCli: async () => void calls.builds++,
    async runSim(/** @type {string[]} */ args) {
      calls.spawns++;
      const spec = JSON.parse(await readFile(args[args.indexOf('--matrix-file') + 1], 'utf8'));
      calls.specs.push(spec);
      const prefix = args[args.indexOf('--matrix-out') + 1];
      const rows = spec.blocks.flatMap((/** @type {any} */ b) => {
        const [t, blk] = b.id.split('.');
        return cells(b.axes).map((c) => ({
          block: b.id,
          ...c,
          status: 'ok',
          error: null,
          ...cellRow(t, blk, c, o),
        }));
      });
      await writeFile(`${prefix}.csv`, '');
      await writeFile(`${prefix}.jsonl`, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
      return { code: 0, stdout: '', stderr: `matrix cells=${rows.length}\n` };
    },
  };
  return { cli, calls };
}

/** `--pair-profile H,O` stub: a Morse well at the reference D_e and r_e (T3 passes). */
const profileRun = async (/** @type {string[]} */ argv) => {
  assert.equal(argv[0], '--pair-profile');
  const lines = ['r_pm\tpe_kj\tf_kj_per_pm\tu_eff_kj'];
  for (let r = 790; r >= 60; r -= 0.5) {
    const u = 487.09 * ((1 - Math.exp(-0.022 * (r - 95.78))) ** 2 - 1);
    lines.push(`${r}\t${u}\t0\t${u}`);
  }
  return { stdout: lines.join('\n'), stderr: '' };
};

/** Run `main` with the real `runMatrix`, the stub CLI, and in-memory writes. */
async function runReport({ md = '', t2Ke = 4.5, doc = loadReference(), argv = ARGV, registry } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'qas-fidelity-'));
  const { cli, calls } = stubCli({ t2Ke });
  const writes = new Map(),
    log = [];
  let runs = 0;
  const deps = {
    runMatrix: (/** @type {any} */ spec, /** @type {any} */ opts) => {
      runs++;
      return runMatrix(spec, { ...opts, dir, cli });
    },
    run: profileRun,
    write: (/** @type {string} */ p, /** @type {string} */ t) => void writes.set(p, t),
    now: () => NOW,
    loadReference: () => doc,
    readUpgradeTodo: () => md,
    outDir: join(dir, 'fidelity'),
    log: (s) => log.push(s),
    ...(registry ? { registry } : {}),
  };
  try {
    let sidecar = null,
      error = null;
    try {
      sidecar = await main(argv, deps);
    } catch (e) {
      error = e;
    }
    return { sidecar, error, calls, runs, writes, log, dir: join(dir, 'fidelity') };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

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
  assert.deepEqual(parseArgs(ARGV), { item: ITEM, baseline: BASE, candidate: CAND, tag: null });
  assert.equal(parseArgs([...ARGV, '--tag', 'wf3']).tag, 'wf3');
  assert.equal(parseArgs(['--item', 'g1', '--candidate', 'x']).baseline, 'baseline');
  assert.throws(() => parseArgs(['--item', 'g1']), /usage/);
  assert.throws(() => parseArgs(['--item', 'g1', '--candidate', 'baseline']), /must differ/);
});

test('missing reference entry stops without a verdict: no spawn, nothing written', async () => {
  // **Validates: Requirements 19.3**
  const real = loadReference();
  const doc = { ...real, entries: real.entries.filter((e) => e.id !== 'h2o.r_oh') };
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
  for (const alias of ['phase-b', 'g15-lj', 'g17-excl', 'g18-cells', 'g19-bo-dyn', 'coul-dsf', 'coul-ewald', 'polar-1']) {
    const { canonical, entries } = referencesFor(doc, alias);
    assert.equal(canonical, 'polarity');
    for (const id of ['h2o.r_oh', 'h2o.theta_hoh', 'water.rdf_oo_peak', 'water.self_diffusion', 'ar2.r_e', 'ar2.well_depth'])
      assert.ok(entries.some((e) => e.id === id), `${alias}: ${id}`);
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
  const low = await runReport({ md: APPROVED.replace('| 4.5 |', '| 4.2 |'), t2Ke: 4.5 });
  assert.equal(low.sidecar.verdict, 'keep-baseline');
  assert.deepEqual(low.sidecar.baselineTests.unapproved, ['T2']);
  const clean = await runReport({ t2Ke: 1 });
  assert.equal(clean.sidecar.verdict, 'accept');
  assert.deepEqual(clean.sidecar.failingDetails, []);
  assert.equal(clean.sidecar.baselineTests.cand, clean.sidecar.baselineTests.base);
});

/** Registry with T22 (over budget at 5.1 ms), T25 (in budget), and phase-A test T99. */
function phaseRegistry() {
  const reg = createRegistry(),
    benchCalls = [];
  const bench = (id, ms, target) => (ctx) => {
    benchCalls.push([id, ctx.config]);
    return { pass: ms <= target, metrics: { mean_ms: ms, p95_ms: ms }, expected: `mean_ms<=${target}` };
  };
  reg.test({ id: 'T22', kind: 'target', exclusive: true, run: bench('T22', 5.1, 4) });
  reg.test({ id: 'T25', kind: 'target', exclusive: true, run: bench('T25', 6, 8) });
  reg.test({
    id: 'T99',
    kind: 'target',
    phase: 'A',
    matrix: [block('r', { scene: 'water_cluster', frames: 10 })],
    check: (rows) => ({ pass: rows.length === 1, metrics: { value: rows[0].value } }),
  });
  reg.test({ id: 'T98', kind: 'target', phase: 'B', run: () => ({ pass: true }) });
  return { reg, benchCalls };
}
const BUDGET_OK = APPROVED.replace(
  '| T2 | ke_ratio | 4.0 | 4.5 | bond.H-O.D | alice |',
  '| T22 | mean_ms | 4 | 5.5 | measured 5.1 ms | alice |',
);
test('--phase: phase blocks and Seed_Sweep in the one sweep, timings, budget line blocks accept', async () => {
  // **Validates: Requirements 2.2, 6.4, 6.5**
  assert.equal(parseArgs([...ARGV, '--phase', 'a']).phase, 'A');
  assert.throws(() => parseArgs([...ARGV, '--phase', 'E']), /--phase must be one of/);
  const { reg, benchCalls } = phaseRegistry();
  const r = await runReport({ t2Ke: 1, argv: [...ARGV, '--phase', 'A'], registry: reg });
  assert.equal(r.error, null);
  const s = r.sidecar;
  assert.deepEqual([r.runs, r.calls.builds, r.calls.spawns], [1, 1, 1]);
  const ids = r.calls.specs[0].blocks.map((b) => b.id);
  assert.ok(ids.includes('phase_T99.r') && ids.includes('SEED.T4') && ids.includes('T1.r0'));
  assert.ok(!ids.some((id) => id.startsWith('phase_T98')), 'phase-B test not in a phase-A report');
  for (const b of r.calls.specs[0].blocks) assert.deepEqual(b.axes.preset, [BASE, CAND], b.id);
  assert.equal(s.realismGain, true);
  assert.equal(s.verdict, 'keep-baseline');
  assert.deepEqual(s.phase.targets.map((t) => [t.id, t.results[BASE].metrics.value, t.results[CAND].metrics.value]), [['T99', 1, 2]]);
  assert.equal(s.phase.seedSweep[CAND].T4.length, 6);
  assert.deepEqual(benchCalls, [['T22', CAND], ['T25', CAND]]);
  assert.deepEqual(s.phase.timings.map((t) => t.status), ['measured', 'measured', 'not registered', 'not registered']);
  assert.deepEqual(s.phase.blockers, ['budget exceeded: T22 mean_ms=5.1 > 4; no approved Threshold_Update, baseline kept']);
  const md = r.writes.get(join(r.dir, `${ITEM}-20240102.md`));
  assert.match(md, /## Phase A/);
  assert.match(md, /- budget exceeded: T22 mean_ms=5\.1 > 4/);
  assert.match(md, /\| T53 \| not registered \|/);
  assert.ok(r.log.some((l) => l.startsWith('budget exceeded: T22')));
  // An approved Threshold_Update stating the measured cost lifts the block.
  const ok = await runReport({ t2Ke: 1, md: BUDGET_OK, argv: [...ARGV, '--phase', 'A'], registry: phaseRegistry().reg });
  assert.equal(ok.sidecar.verdict, 'accept');
  assert.deepEqual(ok.sidecar.phase.blockers, []);
  assert.equal(ok.sidecar.phase.timings[0].budget.approved, true);
});
test('budget gating: an approval below the measured cost does not count; T22/T25 must stay Target_Tests', () => {
  // **Validates: Requirements 3.5, 6.3, 6.5**
  const r = { pass: false, metrics: { mean_ms: 5.1 }, expected: 'mean_ms<=4' };
  assert.equal(budgetCheck('T22', r, BUDGET_OK.replace('| 5.5 |', '| 5.0 |')).approved, false);
  assert.equal(budgetCheck('T22', r, BUDGET_OK).approved, true);
  assert.equal(budgetCheck('T22', { ...r, pass: true }, '').exceeded, false);
  assert.match(budgetCheck('T48', { pass: false, metric: 'no bench line', expected: 'mean_ms<=2' }, '').line, /T48 no measurement/);
  const reg = createRegistry();
  reg.test({ id: 'T22', kind: 'gate', run: () => ({ pass: true }) });
  assert.deepEqual(phaseBlockers([], reg, ''), [
    'T22 is not registered as a Target_Test',
    'T25 is not registered as a Target_Test',
  ]);
  const loose = [{ test: 'T2', key: 'ke_ratio', value: 5, baseline40a8639: 4, direction: 'max' }];
  assert.match(phaseBlockers([], { get: () => ({ kind: 'target' }) }, '', loose)[0], /^threshold rule: T2\.ke_ratio: 5 is looser/);
});
test('the fold plan follows the approvals: T5 and T9 are multi-run blocks only once approved', () => {
  const ids = (/** @type {string} */ md) =>
    fidelitySpec('bond_table', [BASE, CAND], [], [], casesFor(md), activeExperiments(md)).spec.blocks.map(
      (b) => b.id,
    );
  assert.notDeepEqual(ids(APPROVED_540), ids(NO_APPROVALS));
});
