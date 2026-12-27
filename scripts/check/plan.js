/**
 * Check_Command stage selection and skip propagation (pure).
 * @module scripts/check/plan
 */

/**
 * @typedef {{ name: string, deps: string[] }} StageNode
 * @typedef {'passed' | 'failed' | 'skipped'} StageStatus
 * @typedef {Map<string, StageStatus> | Record<string, StageStatus>} StageResults
 */

/**
 * Dependency closure of the requested stage names, in STAGES order.
 * An empty (or missing) request selects every stage.
 * @param {string[] | null | undefined} requested
 * @param {StageNode[]} stages
 * @returns {string[]}
 * @throws {Error} When a requested name or a dependency is not a known stage.
 */
export function selectStages(requested, stages) {
  if (!requested || requested.length === 0) return stages.map((s) => s.name);
  const byName = new Map(stages.map((s) => [s.name, s]));
  const unknown = requested.filter((n) => !byName.has(n));
  if (unknown.length) {
    throw new Error(
      `Unknown stage(s): ${unknown.join(', ')}. Valid stages: ${[...byName.keys()].join(', ')}`,
    );
  }
  const chosen = new Set();
  const pending = [...requested];
  while (pending.length) {
    const name = /** @type {string} */ (pending.pop());
    if (chosen.has(name)) continue;
    const stage = byName.get(name);
    if (!stage) throw new Error(`Unknown dependency stage: ${name}`);
    chosen.add(name);
    pending.push(...(stage.deps ?? []));
  }
  return stages.filter((s) => chosen.has(s.name)).map((s) => s.name);
}

/**
 * Whether a stage should run, given the results of the stages before it.
 * Skipped if any direct dependency failed or was skipped; because skips
 * propagate, this covers transitive dependencies too. A dependency with no
 * result yet does not block the stage.
 * @param {StageNode} stage
 * @param {StageResults} results - Stage name → status.
 * @returns {'run' | 'skipped'}
 */
export function nextStatus(stage, results) {
  const get =
    results instanceof Map
      ? (/** @type {string} */ n) => results.get(n)
      : (/** @type {string} */ n) => results[n];
  const blocked = (stage.deps ?? []).some((d) => {
    const s = get(d);
    return s === 'failed' || s === 'skipped';
  });
  return blocked ? 'skipped' : 'run';
}
