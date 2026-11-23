/**
 * Binary resolution and probe execution (side effects: reads PATH, spawns).
 * Binaries are resolved to absolute paths in `PATH` and `$CARGO_HOME/bin`,
 * so a tool installed earlier in the same process is found without a new shell.
 * @module scripts/toolchain/probe
 */
import { spawnSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Repository root. */
export const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');

/**
 * Cargo binary directory: `$CARGO_HOME/bin`, default `~/.cargo/bin`.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function cargoBin(env = process.env) {
  return join(env.CARGO_HOME || join(homedir(), '.cargo'), 'bin');
}

/**
 * Directories searched for binaries: the cargo bin dir first, then PATH.
 * Cargo bin goes first so rustup proxies win over a system cargo/rustc
 * (e.g. Homebrew) that ignores `rust-toolchain.toml`.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string[]}
 */
export function searchDirs(env = process.env) {
  const cargo = cargoBin(env);
  const dirs = (env.PATH || '').split(delimiter).filter((d) => d && d !== cargo);
  return [cargo, ...dirs];
}

/**
 * Resolve a binary name to an absolute executable path.
 * @param {string} bin - Name or absolute path.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string | null}
 */
export function resolveBin(bin, env = process.env) {
  if (isAbsolute(bin)) return isExecutable(bin) ? bin : null;
  for (const dir of searchDirs(env)) {
    const full = join(dir, bin);
    if (isExecutable(full)) return full;
  }
  return null;
}

/** @param {string} file */
function isExecutable(file) {
  try {
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Environment for child processes: PATH extended with the cargo bin dir,
 * so rustup proxies (cargo, rustc) resolve inside spawned tools.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {NodeJS.ProcessEnv}
 */
export function childEnv(env = process.env) {
  return { ...env, PATH: searchDirs(env).join(delimiter) };
}

/**
 * Run a probe command (read-only) and capture combined stdout/stderr.
 * @param {import('./plan.js').Cmd} cmd - `cwd` is relative to the repo root.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {import('./plan.js').ProbeResult}
 */
export function runProbe(cmd, env = process.env) {
  const bin = resolveBin(cmd.bin, env);
  if (!bin) return { ok: false, output: `${cmd.bin}: not found` };
  const r = spawnSync(bin, cmd.args, {
    cwd: resolve(ROOT, cmd.cwd ?? '.'),
    // Probes are read-only: stop rustup from installing a missing pinned toolchain.
    env: { ...childEnv(env), RUSTUP_AUTO_INSTALL: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 60_000,
  });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  return { ok: !r.error && r.status === 0, output };
}
