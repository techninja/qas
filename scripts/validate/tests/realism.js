/**
 * Realism tests (Req 19.11, 21.1–21.4, 22.28, 22.29):
 *
 * - T23 (Target_Test): `water_cluster`, 500 frames, bath 298 K. Mean O–H bond
 *   length and H–O–H angle from the final positions and bond list, against
 *   `h2o.r_oh` and `h2o.theta_hoh`. Passes when neither error is larger than
 *   the reference uncertainty plus 5% (the Req 21.4 rule).
 * - BOND_AUDIT (Target_Test, no simulation): r0, De, and the harmonic
 *   wavenumber ω = α·√(2·De/μ) of every `BOND_TABLE` pair against
 *   `bond.<pair>.r/.D/.omega`. Only like-for-like reference kinds (r_e, D_e,
 *   ω_e/harmonic) can make a correction candidate; other kinds (r_0, D_0,
 *   mean well depths, observed fundamentals) are reported as kind mismatches
 *   with their error, never silently compared. Passes when no pair is a
 *   correction candidate.
 * - SEEDS (opt-in Target_Test): the seed sweep of Req 19.11. One block per
 *   Baseline_Test and Target_Test on `knallgas`, `h2_f2`, `methane_burn`, each
 *   with seeds +0..+5 (or `--seeds`), joined into the registry's one
 *   Matrix_Sweep. Each test's pure `check` runs on every row; the result lists
 *   per-seed outcomes and passes when no outcome depends on the seed. It runs
 *   only with `node scripts/validate.js SEEDS` or `--seeds <list>`, so a
 *   default run is not slowed.
 *
 * `node scripts/validate/tests/realism.js` prints the full audit table.
 * Each test lives in a `realism*.js` sibling; this module registers them and
 * re-exports their API.
 * @module scripts/validate/tests/realism
 */
import { pathToFileURL } from 'node:url';
import { registry as defaultRegistry } from '../registry.js';
import { block } from '../matrixTests.js';
import { T23_BATH_K, T23_FRAMES, T23_SCENE, checkT23 } from './realismT23.js';
import { auditBondTable } from './realismAudit.js';
import { auditResult, formatAudit } from './realismAuditFormat.js';
import { seedBlocks } from './realismSeeds.js';
import { readUpgradeTodo } from '../thresholdApprovals.js';
import { checkSeeds } from './realismSeedCheck.js';
export { T23_SCENE, T23_FRAMES, T23_BATH_K, WATER_CLUSTER_BOX, checkT23 } from './realismT23.js';
export {
  ATOMIC_WEIGHTS,
  LIKE_KINDS,
  pairEntry,
  pairElements,
  auditBondTable,
} from './realismAudit.js';
export { formatAudit, auditResult } from './realismAuditFormat.js';
export {
  SEED_SCENES,
  DEFAULT_SEEDS,
  SPARK_FRAMES,
  SEED_BASELINES,
  SEED_EXPERIMENTS,
  seedBaselines,
  seedExperiments,
  seedTokens,
  seedBlocks,
} from './realismSeeds.js';
export { seedResults, checkSeeds } from './realismSeedCheck.js';
/** @typedef {Record<string, any>} Row */
// ── Registration ─────────────────────────────────────────────────────────────
/**
 * Register T23, BOND_AUDIT, and SEEDS. @param {{ test: Function }} [reg]
 * @param {string} [md] `UPGRADE_TODO.md` text that selects the SEEDS definitions
 */
export function register(reg = defaultRegistry, md = readUpgradeTodo()) {
  reg.test({
    id: 'T23',
    name: 'water-geometry',
    kind: 'target',
    matrix: [
      block(
        'run',
        { scene: T23_SCENE, frames: T23_FRAMES, bath: T23_BATH_K },
        { detail: ['atoms', 'bond_list'] },
      ),
    ],
    check: (/** @type {Row[]} */ rows) => checkT23(rows),
  });
  reg.test({
    id: 'BOND_AUDIT',
    name: 'bond-table-audit',
    kind: 'target',
    run: () => auditResult(auditBondTable()),
  });
  reg.test({
    id: 'SEEDS',
    name: 'seed-sweep',
    kind: 'target',
    optIn: true,
    matrix: (/** @type {any} */ ctx) => seedBlocks(ctx, md),
    check: (/** @type {Row[]} */ rows, /** @type {any} */ ctx) => checkSeeds(rows, ctx, md),
  });
}
register();
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  console.log(formatAudit(auditBondTable()));
