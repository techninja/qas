/**
 * Phase fields of Validation_Suite tests and the phase checkpoint summary
 * (Req 8.6, 8.8; split from registry.js).
 *
 * A test may carry `phase: 'A' | 'B' | 'C' | 'D'` (or a list of them) and
 * `secondary: true`. A Secondary_Target_Test is reported at its checkpoint
 * with its metric and status but is never a checkpoint blocker.
 * @module scripts/validate/registryPhase
 */
/** @typedef {import('./registry.js').TestDef} TestDef */
/** @typedef {import('./registry.js').Result} Result */
/** @typedef {import('./registry.js').Phase} Phase */
/** Phase letters a test's `phase` field may name. */
export const PHASE_LETTERS = Object.freeze(/** @type {Phase[]} */ (['A', 'B', 'C', 'D']));
/** Phases of a def or result, as a list. @param {{ phase?: Phase | Phase[] }} t */
export const phasesOf = (t) =>
  /** @type {Phase[]} */ ([].concat(/** @type {any} */ (t.phase ?? [])));
/**
 * Check the optional `phase` and `secondary` fields of a test def: `phase`
 * is a letter or a non-empty list of distinct letters; `secondary` is a
 * boolean and only allowed on a Target_Test. Throws naming the test.
 * @param {TestDef} def
 */
export function checkPhaseFields({ id, kind, phase, secondary }) {
  if (phase !== undefined) {
    const list = phasesOf({ phase });
    const bad = list.filter((p) => !PHASE_LETTERS.includes(p));
    if (!list.length || bad.length || new Set(list).size !== list.length)
      throw new Error(
        `test ${id}: phase must be one of ${PHASE_LETTERS.join(', ')} or a list of distinct phases`,
      );
  }
  if (secondary !== undefined && typeof secondary !== 'boolean')
    throw new Error(`test ${id}: secondary must be a boolean`);
  if (secondary === true && kind !== 'target')
    throw new Error(`test ${id}: only a target test can be secondary`);
}
/**
 * The `phase` / `secondary` fields of a def that has them, so results of
 * tests without them keep their shape.
 * @param {TestDef} t
 */
export const phaseFields = (t) => ({
  ...(t.phase !== undefined ? { phase: t.phase } : {}),
  ...(t.secondary !== undefined ? { secondary: t.secondary } : {}),
});
/**
 * Checkpoint summary per phase named by any result: the phase's test ids,
 * how many passed, the blockers (failed tests that are not secondary), and
 * every Secondary_Target_Test with its status and metrics.
 * @param {Result[]} results
 * @returns {Record<string, { tests: string[], passed: number, blockers: string[],
 *   secondary: { id: string, pass: boolean, metrics: Record<string, unknown> }[] }>}
 */
export function checkpoints(results) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const p of PHASE_LETTERS) {
    const of = results.filter((r) => phasesOf(r).includes(p));
    if (!of.length) continue;
    out[p] = {
      tests: of.map((r) => r.id),
      passed: of.filter((r) => r.pass).length,
      blockers: of.filter((r) => !r.pass && r.secondary !== true).map((r) => r.id),
      secondary: of
        .filter((r) => r.secondary === true)
        .map((r) => ({ id: r.id, pass: r.pass, metrics: r.metrics })),
    };
  }
  return out;
}
/**
 * Table lines of the checkpoint summary (empty when no result has a phase).
 * @param {Result[]} results
 * @returns {string[]}
 */
export function checkpointLines(results) {
  return Object.entries(checkpoints(results)).map(([p, c]) => {
    const sec = c.secondary.map((s) => `${s.id}${s.pass ? '✓' : '✗'}`).join(' ');
    return (
      `checkpoint ${p}: ${c.passed}/${c.tests.length} passed, ` +
      `blockers: ${c.blockers.join(', ') || 'none'}` +
      (sec ? `, secondary (not blocking): ${sec}` : '')
    );
  });
}
/**
 * Register the tests of a phase file in `reg`; a test without `phase` gets
 * the file's phase (none for `extras.js`). Returns the registered defs.
 * @param {{ test: (def: TestDef) => TestDef }} reg
 * @param {readonly TestDef[]} tests @param {Phase | Phase[]} [phase]
 */
export const registerPhase = (reg, tests, phase) =>
  tests.map((t) => reg.test(phase === undefined || t.phase !== undefined ? t : { ...t, phase }));
