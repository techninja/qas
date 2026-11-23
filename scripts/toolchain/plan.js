/**
 * Tool evaluation and install planning (pure).
 * @module scripts/toolchain/plan
 */
import { parseVersion, compareVersions, formatVersion, SEMVER_RE } from './version.js';

/**
 * @typedef {{ bin: string, args: string[], cwd?: string }} Cmd
 * @typedef {{ ok: boolean, output: string }} ProbeResult
 * @typedef {object} ToolSpec
 * @property {string} name
 * @property {Cmd} probe - Command whose output identifies the tool.
 * @property {RegExp | null} regex - Version pattern (groups: major, minor, patch).
 * @property {RegExp} [match] - Presence pattern, for tools without a version.
 * @property {string | null} minimum - Minimum (or pinned, with `exact`) version.
 * @property {boolean} [exact] - Require version equal to `minimum`.
 * @property {Cmd | null} install - Non-interactive install command; null = precondition.
 * @property {string} [hint] - Instructions when `install` is null.
 * @property {string[]} deps - Names of tools this one needs installed first.
 * @typedef {{ name: string, present: boolean, version: string | null, satisfies: boolean }} ToolStatus
 * @typedef {{ tool: string, install: Cmd | null, hint?: string }} InstallStep
 */

/**
 * Decide whether a probed tool is present and satisfies its minimum.
 * @param {ToolSpec} spec
 * @param {ProbeResult | null} probeResult
 * @returns {ToolStatus}
 */
export function evaluateTool(spec, probeResult) {
  const output = probeResult?.output ?? '';
  const present = Boolean(probeResult?.ok) && (spec.match ? spec.match.test(output) : true);
  const parsed = present && spec.regex ? parseVersion(output, spec.regex) : null;
  return {
    name: spec.name,
    present,
    version: formatVersion(parsed),
    satisfies: satisfied(spec, present, parsed),
  };
}

/**
 * @param {ToolSpec} spec
 * @param {boolean} present
 * @param {import('./version.js').Version | null} parsed
 * @returns {boolean}
 */
function satisfied(spec, present, parsed) {
  if (!present) return false;
  if (spec.regex && !parsed) return false;
  const min = spec.minimum ? parseVersion(spec.minimum, SEMVER_RE) : null;
  if (!min || !parsed) return true;
  const cmp = compareVersions(parsed, min);
  return spec.exact ? cmp === 0 : cmp >= 0;
}

/**
 * Order specs so every tool follows its dependencies (stable w.r.t. table order).
 * @param {ToolSpec[]} specs
 * @returns {ToolSpec[]}
 */
export function dependencyOrder(specs) {
  const byName = new Map(specs.map((s) => [s.name, s]));
  const done = new Set();
  const visiting = new Set();
  /** @type {ToolSpec[]} */
  const out = [];
  const visit = (/** @type {ToolSpec} */ s) => {
    if (done.has(s.name)) return;
    if (visiting.has(s.name)) throw new Error(`Dependency cycle at ${s.name}`);
    visiting.add(s.name);
    for (const d of s.deps ?? []) {
      const dep = byName.get(d);
      if (!dep) throw new Error(`${s.name} depends on unknown tool ${d}`);
      visit(dep);
    }
    visiting.delete(s.name);
    done.add(s.name);
    out.push(s);
  };
  specs.forEach(visit);
  return out;
}

/**
 * Install steps for every missing or unsatisfied tool, in dependency order.
 * Satisfied tools produce no steps; a tool without a status counts as missing.
 * @param {ToolStatus[]} statuses
 * @param {ToolSpec[]} specs
 * @returns {InstallStep[]}
 */
export function planInstall(statuses, specs) {
  const ok = new Set(statuses.filter((s) => s.satisfies).map((s) => s.name));
  return dependencyOrder(specs)
    .filter((s) => !ok.has(s.name))
    .map((s) => ({ tool: s.name, install: s.install, ...(s.install ? {} : { hint: s.hint }) }));
}

/**
 * Render a command for messages.
 * @param {Cmd | null} cmd
 * @returns {string}
 */
export function commandLine(cmd) {
  if (!cmd) return '(manual install required)';
  const quote = (/** @type {string} */ a) =>
    /^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`;
  const line = [cmd.bin, ...cmd.args].map(quote).join(' ');
  return cmd.cwd ? `(cd ${cmd.cwd} && ${line})` : line;
}
