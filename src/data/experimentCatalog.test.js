/**
 * Experiment_Catalog rules: every `trigger: true` entry lists its
 * `expected_products` (Req 8.5), and every Phase A entry carries the
 * display fields of a Lab_Experiment under a Scene_Catalog id (Req 8.1, 9.1).
 *
 * Catalog convention for `expected_products`: a `trigger: true` entry needs
 * a non-empty list; an untriggered entry may omit it (nothing reacts, e.g.
 * `nacl_dissolve_3d`), and when present it is a list of
 * `{ formula, min_count, verdict }`. The description field is `desc`.
 * Every entry also carries the display-only Lab_Gallery fields: a `layman`
 * title (≤ 40 characters) and a `category` from LAB_CATEGORIES (canvas-first-ui).
 * **Validates: Requirements 8.1, 8.5, 9.1; canvas-first-ui 14.1, 14.2**
 */
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPERIMENT_CATALOG,
  LAB_CATEGORIES,
  VALIDATION_CATEGORY,
  getExperiment,
} from './experimentCatalog.js';
import { PHASE_A_EXPERIMENTS } from './experimentCatalogPhaseA.js';
import { PHASE_B_EXPERIMENTS } from './experimentCatalogPhaseB.js';
import { buildCli, runSim } from '../../scripts/lib/cli.js';
/** Ids of triggered entries with no non-empty `expected_products` list. */
export const missingProducts = (/** @type {any[]} */ catalog) =>
  catalog
    .filter((e) => e.trigger === true)
    .filter((e) => !Array.isArray(e.expected_products) || e.expected_products.length === 0)
    .map((e) => e.id);
const VERDICTS = new Set(['PARTIAL', 'COMPLETE']);
const text = (/** @type {unknown} */ v) => typeof v === 'string' && v.trim().length > 0;
/**
 * Problems with one catalog entry, as `"<id>: <field> ..."` strings.
 * @param {any} e @param {Set<string>} scenes - Scene_Catalog ids.
 * @returns {string[]}
 */
export function entryProblems(e, scenes) {
  const id = e?.id ?? '?';
  const out = [];
  if (!text(e?.id)) out.push(`${id}: id missing`);
  else if (!scenes.has(e.id)) out.push(`${id}: id is not a Scene_Catalog scene`);
  for (const f of ['name', 'equation', 'desc']) if (!text(e?.[f])) out.push(`${id}: ${f} missing`);
  if (!Array.isArray(e?.tags) || !e.tags.length || !e.tags.every(text))
    out.push(`${id}: tags must be a non-empty list of strings`);
  const ep = e?.expected_products;
  if (ep === undefined) {
    if (e?.trigger === true) out.push(`${id}: trigger: true needs expected_products`);
  } else if (!Array.isArray(ep)) out.push(`${id}: expected_products must be a list`);
  else {
    if (e.trigger === true && !ep.length) out.push(`${id}: trigger: true needs expected_products`);
    ep.forEach((p, i) => {
      const ok =
        text(p?.formula) &&
        Number.isInteger(p?.min_count) &&
        p.min_count >= 1 &&
        VERDICTS.has(p?.verdict);
      if (!ok)
        out.push(`${id}: expected_products[${i}] is not { formula, min_count ≥ 1, verdict }`);
    });
  }
  return out;
}
/** Problems with one entry's Lab_Gallery fields, as `"<id>: <field> ..."` strings. */
export function displayProblems(/** @type {any} */ e) {
  const id = e?.id ?? '?';
  const out = [];
  if (!text(e?.layman)) out.push(`${id}: layman missing`);
  else if (e.layman.length > 40) out.push(`${id}: layman longer than 40 characters`);
  if (!LAB_CATEGORIES.includes(e?.category)) out.push(`${id}: category not in LAB_CATEGORIES`);
  if (e?.tags?.includes('validation') && e.category !== VALIDATION_CATEGORY)
    out.push(`${id}: validation tag outside ${VALIDATION_CATEGORY}`);
  return out;
}
/** @type {Set<string>} */
let sceneIds = new Set();
before(async () => {
  await buildCli();
  const { code, stdout, stderr } = await runSim(['--list-scenes']);
  assert.equal(code, 0, stderr);
  sceneIds = new Set(JSON.parse(stdout));
});
test('every trigger: true entry has expected_products', () => {
  assert.deepEqual(missingProducts(EXPERIMENT_CATALOG), []);
});
test('missingProducts flags a triggered entry without a list', () => {
  const cat = [
    { id: 'a', trigger: true, expected_products: [{ formula: 'HF', min_count: 1 }] },
    { id: 'b', trigger: true },
    { id: 'c', trigger: true, expected_products: [] },
    { id: 'd' },
  ];
  assert.deepEqual(missingProducts(cat), ['b', 'c']);
});
test('every Phase A entry is a complete Lab_Experiment under a scene id', (t) => {
  assert.ok(PHASE_A_EXPERIMENTS.length > 0);
  const problems = PHASE_A_EXPERIMENTS.flatMap((e) => entryProblems(e, sceneIds));
  assert.deepEqual(problems, []);
  const none = PHASE_A_EXPERIMENTS.filter((e) => !e.expected_products).map((e) => e.id);
  t.diagnostic(
    `untriggered entries with no expected_products (allowed): ${none.join(', ') || '—'}`,
  );
});
test('every Phase B entry is a complete Lab_Experiment under a scene id', () => {
  assert.ok(PHASE_B_EXPERIMENTS.length > 0);
  assert.deepEqual(
    PHASE_B_EXPERIMENTS.flatMap((e) => entryProblems(e, sceneIds)),
    [],
  );
});
test('every Phase A and B entry is in EXPERIMENT_CATALOG once', () => {
  for (const e of [...PHASE_A_EXPERIMENTS, ...PHASE_B_EXPERIMENTS]) {
    assert.equal(getExperiment(e.id), e, e.id);
    assert.equal(EXPERIMENT_CATALOG.filter((x) => x.id === e.id).length, 1, e.id);
  }
});
test('every entry has a Layman_Title and a Lab_Gallery category', () => {
  assert.ok(LAB_CATEGORIES.includes(VALIDATION_CATEGORY));
  assert.deepEqual(EXPERIMENT_CATALOG.flatMap(displayProblems), []);
});
test('displayProblems reports missing, long, and unknown values', () => {
  const good = { id: 's', layman: 'Salt in water', category: 'Dissolving', tags: ['salt'] };
  assert.deepEqual(displayProblems(good), []);
  assert.deepEqual(displayProblems({ ...good, layman: ' ', category: 'Fire' }), [
    's: layman missing',
    's: category not in LAB_CATEGORIES',
  ]);
  assert.deepEqual(displayProblems({ ...good, layman: 'x'.repeat(41), tags: ['validation'] }), [
    's: layman longer than 40 characters',
    `s: validation tag outside ${VALIDATION_CATEGORY}`,
  ]);
});
test('entryProblems reports each missing field', () => {
  const scenes = new Set(['s']);
  const good = { id: 's', name: 'n', equation: 'e', desc: 'd', tags: ['t'] };
  assert.deepEqual(entryProblems(good, scenes), []);
  assert.deepEqual(entryProblems({ ...good, id: 'x' }, scenes), [
    'x: id is not a Scene_Catalog scene',
  ]);
  assert.deepEqual(entryProblems({ ...good, desc: '', tags: [] }, scenes), [
    's: desc missing',
    's: tags must be a non-empty list of strings',
  ]);
  assert.deepEqual(entryProblems({ ...good, trigger: true }, scenes), [
    's: trigger: true needs expected_products',
  ]);
  const bad = {
    ...good,
    expected_products: [{ formula: 'O3', min_count: 0, verdict: 'COMPLETE' }],
  };
  assert.deepEqual(entryProblems(bad, scenes), [
    's: expected_products[0] is not { formula, min_count ≥ 1, verdict }',
  ]);
});
