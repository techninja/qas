#!/usr/bin/env node
/**
 * Toolchain_Doctor (Req 2): probes every Required_Tool and reports presence,
 * installed version and pinned-version status. Read-only: never installs,
 * removes or modifies a tool. Exits 1 with the install command of each
 * failing tool, 0 when all are satisfied.
 * @module scripts/toolchain/doctor
 */
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateTool, planInstall, commandLine, requiredTools } from './tools.js';
import { cargoBin, resolveBin, runProbe } from './probe.js';

/** @typedef {import('./plan.js').ToolSpec} ToolSpec */
/** @typedef {import('./plan.js').ToolStatus} ToolStatus */
/** @typedef {import('./plan.js').ProbeResult} ProbeResult */

/**
 * Probe and evaluate every tool. The probe runner is injectable for tests.
 * @param {ToolSpec[]} specs
 * @param {(cmd: import('./plan.js').Cmd) => ProbeResult} [probe]
 * @returns {ToolStatus[]}
 */
export function probeAll(specs, probe = runProbe) {
  return specs.map((spec) => evaluateTool(spec, probe(spec.probe)));
}

/**
 * Describe a tool's version requirement.
 * @param {ToolSpec} spec
 * @returns {string}
 */
export function requirement(spec) {
  if (!spec.minimum) return spec.regex ? 'any version' : 'present';
  return spec.exact ? `pinned ${spec.minimum}` : `>= ${spec.minimum}`;
}

/**
 * One report line: status mark, name, installed version, requirement verdict.
 * @param {ToolSpec} spec
 * @param {ToolStatus} status
 * @param {number} [width] - Name column width.
 * @returns {string}
 */
export function formatLine(spec, status, width = 0) {
  const mark = status.satisfies ? 'ok  ' : 'FAIL';
  const name = spec.name.padEnd(width);
  const installed = status.present ? (status.version ?? 'installed') : 'missing';
  const verdict = status.satisfies ? 'satisfied' : status.present ? 'not satisfied' : 'required';
  return `${mark} ${name}  ${installed.padEnd(10)}  ${requirement(spec)} (${verdict})`;
}

/**
 * Build the doctor report and exit code from probe results.
 * @param {ToolSpec[]} specs
 * @param {ToolStatus[]} statuses - Same order as `specs`.
 * @returns {{ lines: string[], exitCode: 0 | 1 }}
 */
export function doctorReport(specs, statuses) {
  const width = Math.max(...specs.map((s) => s.name.length));
  const lines = specs.map((spec, i) => formatLine(spec, statuses[i], width));
  const steps = planInstall(statuses, specs);
  if (steps.length === 0)
    return { lines: [...lines, '', 'All required tools are present.'], exitCode: 0 };
  lines.push('', 'Missing or unsatisfied tools. Install with:');
  for (const step of steps) {
    lines.push(`  ${step.tool}: ${step.install ? commandLine(step.install) : step.hint}`);
  }
  lines.push('', 'Or run `npm run toolchain:install` to install them all.');
  return { lines, exitCode: 1 };
}

/**
 * Line telling the user to put the cargo bin dir on PATH when rustup was
 * found only there; null otherwise.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string | null}
 */
export function pathHint(env = process.env) {
  const dir = cargoBin(env);
  if ((env.PATH || '').split(delimiter).includes(dir)) return null;
  if (resolveBin('rustup', env) !== join(dir, 'rustup')) return null;
  return `Note: ${dir} is not on PATH; add it with: export PATH="$HOME/.cargo/bin:$PATH"`;
}

/**
 * Run the doctor and return its exit code.
 * @param {{ specs?: ToolSpec[], probe?: (cmd: import('./plan.js').Cmd) => ProbeResult, log?: (line: string) => void, env?: NodeJS.ProcessEnv }} [opts]
 * @returns {0 | 1}
 */
export function runDoctor({
  specs = requiredTools(),
  probe = runProbe,
  log = console.log,
  env = process.env,
} = {}) {
  const { lines, exitCode } = doctorReport(specs, probeAll(specs, probe));
  lines.forEach((l) => log(l));
  const hint = pathHint(env);
  if (hint) log(hint);
  return exitCode;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = runDoctor();
}
