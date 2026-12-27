/**
 * Check_Command stage execution (side effects: spawns, writes to the console).
 * Each stage runs with `shell: false`, stdin ignored, `CI=1` and
 * `FORCE_COLOR=0`. Output is teed to the console and the last 50 lines are
 * kept in a ring buffer for the Check_Report. The spawn function is
 * injectable so tests can run the loop with fake stages.
 * @module scripts/check/run
 */
import { spawn as nodeSpawn } from 'node:child_process';
import { resolve } from 'node:path';
import { nextStatus } from './plan.js';
import { RingBuffer } from './ringBuffer.js';
export { RingBuffer };
import { ROOT, childEnv, resolveBin } from '../toolchain/probe.js';

/** Default per-stage timeout: 45 minutes for the exhaustive start-hash suite. */
export const DEFAULT_TIMEOUT_MS = 45 * 60 * 1000;

/**
 * @typedef {{ quick: boolean }} CheckOpts
 * @typedef {{ name: string, deps: string[], cwd?: string, cmd: (opts: CheckOpts) => string[] }} StageDef
 * @typedef {import('./report.js').StageResult} StageResult
 * @typedef {{ ok: boolean, lines: string[] }} SpawnResult
 * @typedef {object} SpawnOpts
 * @property {number} timeoutMs
 * @property {string} [cwd] - Working directory relative to the repo root.
 * @property {(chunk: string) => void} [write] - Tee target for output.
 * @typedef {(argv: string[], opts: SpawnOpts) => Promise<SpawnResult>} SpawnStage
 */

/**
 * Spawn one stage command. Resolves (never rejects) with the exit verdict and
 * the last 50 output lines. Binaries resolve through `PATH` and the cargo bin
 * dir, so cargo is found even when `~/.cargo/bin` is not on `PATH`.
 * @type {SpawnStage}
 */
export function spawnStage(argv, { timeoutMs, cwd = '.', write = (c) => process.stdout.write(c) }) {
  const ring = new RingBuffer();
  const [bin, ...args] = argv;
  const env = { ...childEnv(), CI: '1', FORCE_COLOR: '0' };
  const exe = bin === 'node' ? process.execPath : resolveBin(bin, env);
  if (!exe) {
    const msg = `${bin}: not found on PATH or in the cargo bin dir`;
    write(`${msg}\n`);
    return Promise.resolve({ ok: false, lines: [msg] });
  }
  return new Promise((done) => {
    const child = nodeSpawn(exe, args, {
      cwd: resolve(ROOT, cwd),
      env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 5000).unref();
    }, timeoutMs);
    const onData = (/** @type {Buffer} */ d) => {
      const s = d.toString('utf8');
      write(s);
      ring.write(s);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => {
      clearTimeout(timer);
      ring.write(`\nspawn error: ${err.message}\n`);
      done({ ok: false, lines: ring.lines() });
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (timedOut) ring.write(`\nstage timed out after ${timeoutMs / 1000} s\n`);
      else if (signal) ring.write(`\nstage killed by ${signal}\n`);
      done({ ok: !timedOut && code === 0, lines: ring.lines() });
    });
  });
}

/**
 * Run the selected stages in STAGES order. A stage whose dependency failed
 * or was skipped is skipped; every other stage runs.
 * @param {object} input
 * @param {StageDef[]} input.stages - Full STAGES list.
 * @param {string[]} input.selected - Names to run (from `selectStages`).
 * @param {CheckOpts} input.opts
 * @param {number} [input.timeoutMs]
 * @param {SpawnStage} [input.spawn]
 * @param {(s: string) => void} [input.log]
 * @param {() => number} [input.now] - Milliseconds clock.
 * @returns {Promise<StageResult[]>}
 */
export async function runStages({
  stages,
  selected,
  opts,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  spawn = spawnStage,
  log = console.log,
  now = Date.now,
}) {
  /** @type {Map<string, import('./plan.js').StageStatus>} */
  const status = new Map();
  /** @type {StageResult[]} */
  const results = [];
  for (const stage of stages.filter((s) => selected.includes(s.name))) {
    if (nextStatus(stage, status) === 'skipped') {
      const because = stage.deps.find(
        (d) => status.get(d) === 'failed' || status.get(d) === 'skipped',
      );
      status.set(stage.name, 'skipped');
      results.push({ name: stage.name, status: 'skipped', durationS: 0, skippedBecause: because });
      log(`\n── ${stage.name}: skipped (needs ${because})`);
      continue;
    }
    const argv = stage.cmd(opts);
    log(`\n── ${stage.name}: ${stage.cwd ? `(in ${stage.cwd}) ` : ''}${argv.join(' ')}`);
    const t0 = now();
    const r = await spawn(argv, { timeoutMs, cwd: stage.cwd });
    const durationS = Math.round((now() - t0) / 100) / 10;
    const st = r.ok ? 'passed' : 'failed';
    status.set(stage.name, st);
    results.push({ name: stage.name, status: st, durationS, ...(r.ok ? {} : { output: r.lines }) });
    log(`── ${stage.name}: ${st} (${durationS.toFixed(1)} s)`);
  }
  return results;
}
