/**
 * Proposed T24 definition (realism-expansion task 5.40, `reactionDefs.js`
 * `T24_DEFS`): per scene a 1500 K photolysis run and a no-ignition run over
 * seeds +0..+5; pass when every scene's H₂O sum reaches its floor and no
 * `knallgas_3d_ign` no-ignition seed loses a reactant (the `knallgas` one is
 * reported only). `<scene>.pass` gives each scene's verdict. Applied only
 * once approved (`reactionYield.js` `useProposed`).
 * @module scripts/validate/tests/experimentsT24Proposed
 */
import { T24_DEFS } from './reactionDefs.js';
import { checkYield, splitRows, yieldBlocks } from './reactionYield.js';

/** Block id prefix per T24 scene (block ids must not contain `.`). */
export const T24_PREFIX = Object.freeze({ knallgas: 'k_', knallgas_3d_ign: 'k3d_' });
/** @param {string} scene */
const prefixOf = (scene) => T24_PREFIX[/** @type {keyof typeof T24_PREFIX} */ (scene)];

/** Matrix_Blocks of the proposed T24. */
export const t24ProposedMatrix = () => T24_DEFS.flatMap((d) => yieldBlocks(d, prefixOf(d.scene)));

/**
 * Proposed T24 check: `checkYield` per scene, metrics prefixed by scene.
 * @param {Record<string, any>[]} rows
 */
export function checkT24Proposed(rows) {
  /** @type {Record<string, unknown>} */
  const metrics = {};
  /** @type {Record<string, unknown>} */
  const expected = {};
  const details = [];
  let pass = true;
  for (const d of T24_DEFS) {
    const { runs, ctls } = splitRows(rows, prefixOf(d.scene));
    const r = checkYield(d, runs, ctls);
    metrics[`${d.scene}.pass`] = r.pass;
    for (const [k, v] of Object.entries(r.metrics)) metrics[`${d.scene}.${k}`] = v;
    for (const [k, v] of Object.entries(r.expected)) expected[`${d.scene}.${k}`] = v;
    details.push(`${d.scene}: ${r.detail}`);
    pass &&= r.pass;
  }
  return { pass, metrics, expected, detail: details.join('\n  ') };
}
