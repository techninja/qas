/** Fidelity_Report temporary sweep harness shared by tests. */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runMatrix } from '../sweep/run.js';
import { loadReference } from './reference.js';
import { main } from './fidelity.js';
import { ARGV, NOW, cellRow, cells } from './fidelityTestData.js';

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
export async function runReport({
  md = '',
  t2Ke = 4.5,
  doc = loadReference(),
  argv = ARGV,
  registry,
} = {}) {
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
    return {
      sidecar,
      error,
      calls,
      runs,
      writes,
      log,
      dir: join(dir, 'fidelity'),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
