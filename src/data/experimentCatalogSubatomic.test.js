/**
 * The Subatomic_Layer catalog split (subatomic-expansion task 1.14, Req
 * 20.1): every entry is a complete Lab_Experiment under a Scene_Catalog id,
 * the entries are exactly the scenes with `subatomic: true` in
 * `wasm-kernel/src/scenes.rs`, each is in EXPERIMENT_CATALOG once, and the
 * Lab_Gallery shows them under their own category with its own glyph. A
 * scene's `decayClock` (task 3.11) is the factor the kernel sets at load,
 * and its card quotes the factor and the half-life it shows; a scene's
 * `crossSection` (task 3.33) is the kernel's Cross_Section_Scale, and its
 * card marks it illustrative.
 * **Validates: Requirements 20.1, 20.2, 31.7, 33.5**
 */
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXPERIMENT_CATALOG, LAB_CATEGORIES, getExperiment } from './experimentCatalog.js';
import { SUBATOMIC_CATEGORY, SUBATOMIC_EXPERIMENTS } from './experimentCatalogSubatomic.js';
import { categoryIcon } from '../sim/labGallery.js';
import { scaleText } from '../sim/inspectorCompCapture.js';
import { FRAMES_PER_S, FS_PER_FRAME } from '../pages/sandbox/sandboxFieldUnits.js';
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

/** The Detailed_Tier entry of a nuclide id. @param {string} id */
function nuclide(id) {
  const url = new URL('../../reference/nuclides.subatomic.v1.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')).nuclides.find((/** @type {any} */ e) => e.id === id);
}

test('a scene clock in the catalog is the kernel’s, with its half-lives (task 3.11)', async () => {
  for (const e of SUBATOMIC_EXPERIMENTS) {
    // `qas_sim` prints the [decay] line, with the factor, for a scene with its own clock only.
    const { code, stderr } = await runSim([e.id, '1', '--no-timing']);
    assert.equal(code, 0, stderr);
    const kernel = stderr.match(/^\[decay\] decay_scale=(\S+) /m)?.[1];
    // And the [capture] line for a scene with its own Cross_Section_Scale (task 3.33),
    // which the card states with an Illustrative_Marker.
    const xs = stderr.match(/^\[capture\] xs_scale=(\S+) /m)?.[1];
    if (!e.crossSection) assert.equal(xs, undefined, `${e.id}: the tabulated cross sections`);
    else {
      assert.equal(Number(xs), e.crossSection.scale, `${e.id}: the k the kernel sets at load`);
      assert.match(e.marker?.text, new RegExp(`cross sections ×${scaleText(e.crossSection.scale)}$`), e.id); // prettier-ignore
      assert.match(e.marker.why, /illustrative/, e.id);
    }
    if (!e.decayClock) {
      assert.equal(kernel, undefined, `${e.id}: the real half-lives`);
      assert.equal(e.marker, undefined, `${e.id}: nothing to mark`);
      continue;
    }
    const { scale, nuclide: id, halfLife, shownS } = e.decayClock;
    assert.equal(Number(kernel), scale, `${e.id}: the factor the kernel sets at load`);
    // The card marks the clock illustrative too (task 3.16).
    assert.ok(e.marker?.text.startsWith(`decay clock ×${scaleText(scale)}`), `${e.id}: marked`);
    assert.match(e.marker.why, new RegExp(`${scaleText(scale)} times faster.*about ${shownS} s at 1× speed.*illustrative`), e.id); // prettier-ignore
    const n = nuclide(id);
    assert.equal(halfLife, `${n.half_life.value} ${n.half_life.unit}`, `${e.id}: NUBASE2020 ${id}`);
    const shown = n.half_life_s / scale / (FS_PER_FRAME * 1e-15 * FRAMES_PER_S);
    assert.ok(Math.abs(shown / shownS - 1) < 0.02, `${e.id}: ${id} shows t½ ${shown.toFixed(2)} s`);
    assert.ok(
      e.desc.includes(`${scaleText(scale)} times faster`),
      `${e.id}: the card names the factor`,
    );
    assert.ok(e.desc.includes(`about ${shownS} s at 1× speed`), `${e.id}: and the shown half-life`);
  }
});

test('the Atoms & nuclei category sits before Validation with its own glyph', () => {
  const at = LAB_CATEGORIES.indexOf(SUBATOMIC_CATEGORY);
  assert.equal(at, LAB_CATEGORIES.indexOf('Molecules') + 1);
  assert.equal(LAB_CATEGORIES.at(-1), 'Validation');
  assert.equal(categoryIcon(SUBATOMIC_CATEGORY), 'category-atoms-nuclei');
});
