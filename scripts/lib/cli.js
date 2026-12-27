/**
 * The `qas_sim` CLI_Harness: build it once per process and run it.
 * Shared by the Sweep_Runner (`scripts/sweep/`) and the Validation_Suite
 * harness (`scripts/validate/harness.js` re-exports `buildCli` and `runSim`).
 *
 * cargo runs from `wasm-kernel/` so rustup picks the pinned toolchain from
 * `wasm-kernel/rust-toolchain.toml`, and resolves through `$CARGO_HOME/bin`
 * because `~/.cargo/bin` may not be on PATH.
 * @module scripts/lib/cli
 */
import { spawn as nodeSpawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { ROOT, childEnv, resolveBin } from '../toolchain/probe.js';

/** Directory holding `Cargo.toml` and `rust-toolchain.toml`. */
export const KERNEL_DIR = join(ROOT, 'wasm-kernel');

/** cargo arguments of the release CLI build. */
export const BUILD_ARGS = ['build', '--release', '--features', 'cli', '--bin', 'qas_sim'];

/**
 * Path of the release `qas_sim` binary (honours `CARGO_TARGET_DIR`).
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function simBin(env = process.env) {
  // cargo resolves a relative CARGO_TARGET_DIR against its cwd (KERNEL_DIR).
  return resolve(KERNEL_DIR, env.CARGO_TARGET_DIR || 'target', 'release', 'qas_sim');
}

/**
 * @typedef {object} SimResult
 * @property {number} code - Exit code (1 when killed by a signal or spawn failed).
 * @property {string} stdout
 * @property {string} stderr
 */

/**
 * @typedef {object} RunSimOpts
 * @property {NodeJS.ProcessEnv} [env] - Extra variables merged over `process.env`.
 * @property {boolean} [echo] - Also copy the child's stdout/stderr to this process's.
 * @property {string} [cwd] - Working directory (default: repo root).
 */

/**
 * Create a `{buildCli, runSim}` pair. The default instance below is what
 * callers use; tests pass a fake `spawn` to count builds and runs.
 * @param {object} [deps]
 * @param {typeof nodeSpawn} [deps.spawn]
 * @param {(bin: string, env?: NodeJS.ProcessEnv) => string | null} [deps.which]
 */
export function createCli({ spawn = nodeSpawn, which = resolveBin } = {}) {
  /** @type {Promise<string> | null} */
  let built = null;

  /**
   * Build the release CLI once per process (memoised). cargo output goes to
   * stderr so stdout stays clean for callers that parse it. A failed build
   * clears the memo so a later call retries.
   * @returns {Promise<string>} Path of the built binary.
   */
  function buildCli() {
    if (built) return built;
    built = new Promise((ok, fail) => {
      const env = childEnv();
      const cargo = which('cargo', env);
      if (!cargo) return fail(new Error('cargo: not found on PATH or in the cargo bin dir'));
      const p = spawn(cargo, BUILD_ARGS, {
        cwd: KERNEL_DIR,
        env,
        stdio: ['ignore', process.stderr, 'inherit'],
      });
      p.on('error', (e) => fail(new Error(`cargo build failed to start: ${e.message}`)));
      p.on('close', (code) =>
        code === 0
          ? ok(simBin(env))
          : fail(new Error(`cargo ${BUILD_ARGS.join(' ')} exited with ${code}`)),
      );
    });
    built.catch(() => {
      built = null;
    });
    return built;
  }

  /**
   * Run the built `qas_sim` binary with `args` and capture its output.
   * Does not build; call `buildCli()` first.
   * @param {string[]} args
   * @param {RunSimOpts} [opts]
   * @returns {Promise<SimResult>}
   */
  function runSim(args, { env = {}, echo = false, cwd = ROOT } = {}) {
    return new Promise((ok) => {
      const full = childEnv({ ...process.env, ...env });
      const p = spawn(simBin(full), args, { cwd, env: full, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      p.stdout?.setEncoding('utf8');
      p.stderr?.setEncoding('utf8');
      p.stdout?.on('data', (d) => {
        stdout += d;
        if (echo) process.stdout.write(d);
      });
      p.stderr?.on('data', (d) => {
        stderr += d;
        if (echo) process.stderr.write(d);
      });
      p.on('error', (e) => {
        stderr += `qas_sim: ${e.message}\n`;
      });
      p.on('close', (code) => ok({ code: code ?? 1, stdout, stderr }));
    });
  }

  return { buildCli, runSim };
}

// `scripts/test.js node` builds once before the test files start and sets QAS_SIM_PREBUILT=1 for
// them: cargo re-copies target/release/qas_sim on every build, even one that compiles nothing, so
// a build in one file could make another file's spawn of the binary miss it.
const defaultCli =
  process.env.QAS_SIM_PREBUILT === '1'
    ? { ...createCli(), buildCli: () => Promise.resolve(simBin()) }
    : createCli();

/** Build the release CLI once per process. */
export const buildCli = defaultCli.buildCli;

/** Run the built `qas_sim` binary. */
export const runSim = defaultCli.runSim;
