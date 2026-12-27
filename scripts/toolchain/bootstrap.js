#!/usr/bin/env node
/**
 * Toolchain_Bootstrap (Req 1): probes every Required_Tool, installs the
 * missing or unsatisfied ones one at a time without prompting, re-probes and
 * prints the name/version table. Satisfied tools are left unchanged, so a
 * second run installs nothing (idempotence, Req 1.7).
 *
 * Usage: node scripts/toolchain/bootstrap.js [--ci]
 *   --ci  install Playwright Chromium with `--with-deps` (system packages).
 * @module scripts/toolchain/bootstrap
 */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planInstall, commandLine, requiredTools } from './tools.js';
import { ROOT, childEnv, resolveBin, runProbe } from './probe.js';
import { probeAll, formatLine } from './doctor.js';

/** @typedef {import('./plan.js').ToolSpec} ToolSpec */
/** @typedef {import('./plan.js').ToolStatus} ToolStatus */
/** @typedef {import('./plan.js').InstallStep} InstallStep */
/** @typedef {import('./plan.js').Cmd} Cmd */
/** @typedef {import('./plan.js').ProbeResult} ProbeResult */
/**
 * Spawn function with the `spawnSync` signature (injectable for tests).
 * @typedef {(bin: string, args: string[], opts: import('node:child_process').SpawnSyncOptions) => { status: number | null, error?: Error, signal?: NodeJS.Signals | null }} SpawnFn
 */

/** Line telling the user how to put cargo on PATH in a new shell (Req 1.6). */
export const PATH_LINE = 'export PATH="$HOME/.cargo/bin:$PATH"';

/**
 * Run one install step. The binary is resolved at call time, so tools
 * installed by earlier steps (in `$CARGO_HOME/bin`) are found in this run.
 * stdin is ignored, so no step can wait on a prompt.
 * @param {InstallStep} step
 * @param {{ spawn?: SpawnFn, env?: NodeJS.ProcessEnv, root?: string }} [opts]
 * @returns {{ ok: boolean, command: string, reason?: string }}
 */
export function runStep(step, { spawn = spawnSync, env = process.env, root = ROOT } = {}) {
  const command = commandLine(step.install);
  if (!step.install) return { ok: false, command, reason: step.hint ?? 'no install command' };
  const bin = resolveBin(step.install.bin, env);
  if (!bin) return { ok: false, command, reason: `${step.install.bin}: not found` };
  const r = spawn(bin, step.install.args, {
    cwd: resolve(root, step.install.cwd ?? '.'),
    env: { ...childEnv(env), CI: env.CI ?? '1', RUSTUP_INIT_SKIP_PATH_CHECK: 'yes' },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (r.error) return { ok: false, command, reason: r.error.message };
  if (r.status !== 0)
    return {
      ok: false,
      command,
      reason: r.signal ? `killed by ${r.signal}` : `exit code ${r.status}`,
    };
  return { ok: true, command };
}

/**
 * Run install steps in order, stopping at the first failure (Req 1.5).
 * Prints the cargo PATH line after rustup installs (Req 1.6).
 * @param {InstallStep[]} steps
 * @param {{ spawn?: SpawnFn, env?: NodeJS.ProcessEnv, root?: string, log?: (line: string) => void }} [opts]
 * @returns {{ exitCode: 0 | 1, installed: string[], failed: { tool: string, command: string, reason?: string } | null }}
 */
export function runSteps(
  steps,
  { spawn = spawnSync, env = process.env, root = ROOT, log = console.log } = {},
) {
  /** @type {string[]} */
  const installed = [];
  for (const step of steps) {
    log(`==> Installing ${step.tool}: ${commandLine(step.install)}`);
    const r = runStep(step, { spawn, env, root });
    if (!r.ok) {
      log(`FAILED to install ${step.tool}`);
      log(`  command: ${r.command}`);
      if (r.reason) log(`  reason:  ${r.reason}`);
      return {
        exitCode: 1,
        installed,
        failed: { tool: step.tool, command: r.command, reason: r.reason },
      };
    }
    installed.push(step.tool);
    if (step.tool === 'rustup')
      log(
        `rustup installed. To use cargo in a new shell, add to your shell profile:\n  ${PATH_LINE}`,
      );
  }
  return { exitCode: 0, installed, failed: null };
}

/**
 * Final table: one line per tool with name and installed version (Req 1.4),
 * plus any tool still unsatisfied after installing.
 * @param {ToolSpec[]} specs
 * @param {ToolStatus[]} statuses - Same order as `specs`.
 * @returns {{ lines: string[], exitCode: 0 | 1 }}
 */
export function finalTable(specs, statuses) {
  const width = Math.max(...specs.map((s) => s.name.length));
  const lines = ['', 'Toolchain:', ...specs.map((spec, i) => formatLine(spec, statuses[i], width))];
  const bad = statuses.filter((s) => !s.satisfies).map((s) => s.name);
  if (bad.length === 0)
    return { lines: [...lines, '', 'All required tools are present.'], exitCode: 0 };
  return {
    lines: [...lines, '', `Still unsatisfied after install: ${bad.join(', ')}`],
    exitCode: 1,
  };
}

/**
 * Probe, install what is missing, re-probe and print the table.
 * @param {{ ci?: boolean, specs?: ToolSpec[], probe?: (cmd: Cmd) => ProbeResult, spawn?: SpawnFn, env?: NodeJS.ProcessEnv, root?: string, log?: (line: string) => void }} [opts]
 * @returns {0 | 1}
 */
export function runBootstrap({
  ci = false,
  specs = requiredTools({ ci }),
  probe = runProbe,
  spawn = spawnSync,
  env = process.env,
  root = ROOT,
  log = console.log,
} = {}) {
  const steps = planInstall(probeAll(specs, probe), specs);
  if (steps.length === 0) log('All required tools already satisfied; nothing to install.');
  const run = runSteps(steps, { spawn, env, root, log });
  if (run.exitCode !== 0) return 1;
  const table = finalTable(specs, probeAll(specs, probe));
  table.lines.forEach((l) => log(l));
  if (run.installed.includes('rustup')) log(`\nTo use cargo in a new shell: ${PATH_LINE}`);
  return table.exitCode;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = runBootstrap({ ci: process.argv.includes('--ci') });
}
