/**
 * The Subatomic_Layer catalog split (subatomic-expansion task 1.14, Req
 * 20.1): every entry is a complete Lab_Experiment under a Scene_Catalog id,
 * the entries are exactly the scenes with `subatomic: true` in
 * `wasm-kernel/src/scenes.rs`, each is in EXPERIMENT_CATALOG once, and the
 * Lab_Gallery shows them under their own category with its own glyph.
 * **Validates: Requirements 20.1**
 */
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXPERIMENT_CATALOG, LAB_CATEGORIES, getExperiment } from './experimentCatalog.js';
import { SUBATOMIC_CATEGORY, SUBATOMIC_EXPERIMENTS } from './experimentCatalogSubatomic.js';
import { categoryIcon } from '../sim/labGallery.js';
import { buildCli, runSim } from '../../scripts/lib/cli.js';

const text = (/** @type {unknown} */ v) => typeof v === 'string' && v.trim().length > 0;
/** Missing display fields of an entry (the Phase A rules of experimentCatalog.test.js). */
const missing = (/** @type {any} */ e) =>
  ['id', 'name', 'layman', 'equation', 'desc', 'icon', 'dH']
    .filter((f) => !text(e[f]))
    .concat(Array.isArray(e.tags) && e.tags.length && e.tags.every(text) ? [] : ['tags'])
    .concat(e.layman?.length > 40 ? ['layman ≤ 40'] : [])
    .map((f) => `${e.id}: ${f}`);

/** Scene_Catalog ids with the Subatomic_Layer flag on, from the Rust source. */
function optedInScenes() {
  const rs = readFileSync(new URL('../../wasm-kernel/src/scenes.rs', import.meta.url), 'utf8');
  return [...rs.matchAll(/SceneDef\{id:"(\w+)"[^}]*?subatomic:true/g)].map((m) => m[1]);
}

/** @type {Set<string>} */
let sceneIds = new Set();
before(async () => {
  await buildCli();
  const { code, stdout, stderr } = await runSim(['--list-scenes']);
  assert.equal(code, 0, stderr);
  sceneIds = new Set(JSON.parse(stdout));
});

test('every Subatomic_Layer entry is a complete Lab_Experiment of an opted-in scene', () => {
  assert.ok(SUBATOMIC_EXPERIMENTS.length > 0);
  assert.deepEqual(SUBATOMIC_EXPERIMENTS.flatMap(missing), []);
  for (const e of SUBATOMIC_EXPERIMENTS)
    assert.ok(sceneIds.has(e.id), `${e.id}: a Scene_Catalog id`);
  // Nothing is triggered: the ops are the user's, so no expected_products.
  assert.ok(SUBATOMIC_EXPERIMENTS.every((e) => !e.trigger && !e.expected_products));
  assert.deepEqual(
    SUBATOMIC_EXPERIMENTS.map((e) => e.id),
    optedInScenes(),
    'the split holds exactly the scenes with subatomic: true, in catalog order',
  );
  for (const e of SUBATOMIC_EXPERIMENTS) {
    assert.equal(e.category, SUBATOMIC_CATEGORY, e.id);
    assert.equal(getExperiment(e.id), e, e.id);
    assert.equal(EXPERIMENT_CATALOG.filter((x) => x.id === e.id).length, 1, e.id);
  }
});

test('the Atoms & nuclei category sits before Validation with its own glyph', () => {
  const at = LAB_CATEGORIES.indexOf(SUBATOMIC_CATEGORY);
  assert.equal(at, LAB_CATEGORIES.indexOf('Molecules') + 1);
  assert.equal(LAB_CATEGORIES.at(-1), 'Validation');
  assert.equal(categoryIcon(SUBATOMIC_CATEGORY), 'category-atoms-nuclei');
});
