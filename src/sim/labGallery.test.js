/**
 * Lab_Gallery logic: category grouping, search, tag and validation filters,
 * and card shaping, over the real Experiment_Catalog (pure functions, no DOM).
 * **Validates: Requirements 14.1, 14.2, 14.3, 14.5**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXPERIMENT_CATALOG,
  LAB_CATEGORIES,
  VALIDATION_CATEGORY,
  getExperiment,
} from "#data/experimentCatalog.js";
import { UI_ICONS } from "#utils/uiIcons.js";
import {
  buildGallery,
  cardView,
  categoryIcon,
  categorySlug,
  enthalpy,
  filterEntries,
  fold,
  groupEntries,
  matchesQuery,
} from "./labGallery.js";

const ids = (/** @type {any[]} */ list) => list.map((e) => e.id).sort();
const isValidation = (/** @type {any} */ e) =>
  e.category === VALIDATION_CATEGORY;

test("categorySlug lower-cases and joins non-alphanumeric runs with -", () => {
  assert.equal(categorySlug("Acids & bases"), "acids-bases");
  assert.equal(categorySlug("Gases & phases"), "gases-phases");
  assert.equal(categorySlug("  Water! "), "water");
});

test("every LAB_CATEGORIES label has its own Icon_Set glyph; unknown labels fall back", () => {
  for (const c of LAB_CATEGORIES) {
    assert.equal(categoryIcon(c), `category-${categorySlug(c)}`, c);
    assert.ok(Object.hasOwn(UI_ICONS, categoryIcon(c)), c);
  }
  assert.equal(categoryIcon("Nuclear"), "category-other");
  assert.equal(categoryIcon(undefined), "category-other");
});

test("fold maps sub- and superscript digits to ASCII", () => {
  assert.equal(fold("2H₂ + O₂ → 2H₂O"), "2h2 + o2 → 2h2o");
  assert.equal(fold("H₃O⁺ 10²³"), "h3o⁺ 1023");
});

test("search matches name, Layman_Title, formula and tags, every word", () => {
  const knallgas = getExperiment("knallgas");
  assert.ok(matchesQuery(knallgas, ""));
  assert.ok(matchesQuery(knallgas, "oxyhydrogen"), "technical name");
  assert.ok(matchesQuery(knallgas, "EXPLODE"), "Layman_Title, any case");
  assert.ok(matchesQuery(knallgas, "h2o"), "formula, ASCII digits");
  assert.ok(matchesQuery(knallgas, "spark"), "tag");
  assert.ok(matchesQuery(knallgas, "hydrogen  water"), "words in any field");
  assert.ok(!matchesQuery(knallgas, "hydrogen chlorine"), "one word missing");
});

test("validation scenes are hidden by default and shown by the toggle", () => {
  const shown = filterEntries(EXPERIMENT_CATALOG);
  assert.ok(shown.length > 0 && shown.every((e) => !isValidation(e)));
  assert.deepEqual(
    ids(shown),
    ids(EXPERIMENT_CATALOG.filter((e) => !isValidation(e))),
  );
  assert.deepEqual(
    ids(filterEntries(EXPERIMENT_CATALOG, { showValidation: true })),
    ids(EXPERIMENT_CATALOG),
  );
});

test("the tag filter keeps exactly the entries with that tag", () => {
  const hits = filterEntries(EXPERIMENT_CATALOG, { tag: "combustion" });
  assert.ok(hits.length > 1);
  assert.deepEqual(
    ids(hits),
    ids(
      EXPERIMENT_CATALOG.filter(
        (e) => e.tags.includes("combustion") && !isValidation(e),
      ),
    ),
  );
});

test("groups follow LAB_CATEGORIES order and partition the entries", () => {
  for (const showValidation of [false, true]) {
    const entries = filterEntries(EXPERIMENT_CATALOG, { showValidation });
    const groups = groupEntries(entries);
    const order = groups.map((g) => LAB_CATEGORIES.indexOf(g.category));
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b),
    );
    assert.ok(
      groups.every(
        (g) =>
          g.entries.length > 0 &&
          g.entries.every((e) => e.category === g.category),
      ),
    );
    assert.deepEqual(ids(groups.flatMap((g) => g.entries)), ids(entries));
  }
});

test("a category outside the order follows in first-seen order with the fallback icon", () => {
  const groups = groupEntries([
    { id: "a", category: "Nuclear" },
    { id: "b", category: "Water" },
    { id: "c" },
  ]);
  assert.deepEqual(
    groups.map((g) => [g.category, g.icon]),
    [
      ["Water", "category-water"],
      ["Nuclear", "category-other"],
      ["Other", "category-other"],
    ],
  );
});

test("buildGallery counts hits and drops a tag the toggle has hidden", () => {
  const nValidation = EXPERIMENT_CATALOG.filter(isValidation).length;
  const all = buildGallery(EXPERIMENT_CATALOG, { showValidation: true });
  assert.equal(all.count, EXPERIMENT_CATALOG.length);
  assert.equal(all.validationCount, nValidation);
  assert.ok(all.tags.includes("validation"));
  const hidden = buildGallery(EXPERIMENT_CATALOG, { tag: "validation" });
  assert.equal(hidden.tag, "");
  assert.ok(!hidden.tags.includes("validation"));
  assert.equal(hidden.count, EXPERIMENT_CATALOG.length - nValidation);
  assert.equal(
    buildGallery(EXPERIMENT_CATALOG, { query: "no-such-experiment" }).count,
    0,
  );
});

test("enthalpy reads the sign and scales the bar logarithmically", () => {
  assert.deepEqual(
    [
      enthalpy("−484").kind,
      enthalpy("+285").kind,
      enthalpy("0").kind,
      enthalpy(undefined).kind,
    ],
    ["exo", "endo", "neutral", "neutral"],
  );
  assert.equal(enthalpy("-57").kind, "exo");
  assert.equal(enthalpy("0").bar, 0);
  assert.equal(enthalpy(undefined).text, "—");
  assert.ok(
    enthalpy("+4").bar < enthalpy("−57").bar &&
      enthalpy("−57").bar < enthalpy("−1644").bar,
  );
  assert.ok(enthalpy("−1644").bar < 1);
  assert.equal(enthalpy("+5000").bar, 1);
  assert.equal(enthalpy("−484").hint, "releases heat");
});

test("cardView puts the Layman_Title first and keeps the technical name", () => {
  const v = cardView(getExperiment("knallgas"));
  assert.equal(v.title, "Hydrogen and oxygen explode into water");
  assert.equal(v.name, "Knallgas — Oxyhydrogen");
  assert.equal(v.formula, "2H₂ + O₂ → 2H₂O");
  assert.equal(v.icon, "category-combustion");
  assert.equal(v.ignition, "spark");
  assert.equal(v.trigger, true);
  const plain = cardView({
    id: "x",
    name: "Plain",
    equation: "A → B",
    category: "Water",
    tags: [],
  });
  assert.deepEqual(
    [plain.title, plain.name, plain.trigger, plain.ignition, plain.marker],
    ["Plain", "", false, "", null],
  );
});

test("cardView carries a scene’s Illustrative_Marker (tasks 3.33, 3.16)", () => {
  const v = cardView(getExperiment("neutron_activation"));
  assert.equal(v.title, "Make iodine radioactive with neutrons");
  assert.equal(v.marker?.text, "decay clock ×3.3×10¹⁵ · cross sections ×10⁸");
  assert.match(v.marker?.why ?? '', /3\.3×10¹⁵ times faster.*10⁸ times the measured ones.*illustrative/); // prettier-ignore
  assert.equal(
    cardView(getExperiment("tritium_decay")).marker?.text,
    "decay clock ×4.3×10²⁰",
  );
  // Task 15.14 (Req 57.7): Auto's clock and the cross sections.
  assert.equal(cardView(getExperiment('beam_target')).marker?.text, 'decay clock Auto · cross sections ×10⁸'); // prettier-ignore
  const xray = cardView(getExperiment("xray_tube"));
  assert.deepEqual([xray.title, xray.name, xray.icon], ['Fire electrons at a copper target', 'Copper X-ray tube: lines and continuum', 'category-atoms-nuclei']); // prettier-ignore
  assert.equal(
    xray.marker?.text,
    "rates, cross sections and continuum illustrative",
  );
  assert.equal(cardView(getExperiment("knallgas")).marker, null);
});
