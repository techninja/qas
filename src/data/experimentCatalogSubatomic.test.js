/**
 * The Subatomic_Layer catalog split (subatomic-expansion task 1.14, Req
 * 20.1): every entry is a complete Lab_Experiment under a Scene_Catalog id,
 * the entries are exactly the scenes with `subatomic: true` in
 * `wasm-kernel/src/scenes.rs`, each is in EXPERIMENT_CATALOG once, and the
 * Lab_Gallery shows them under their own category with its own glyph. A
 * scene's `decayClock` (task 3.11) is the factor the kernel sets at load,
 * and its card quotes the factor and the half-life it shows; a scene's
 * `crossSection` (task 3.33) is the kernel's Cross_Section_Scale, and its
 * card marks it illustrative. The superheavy_chain card (task 13.7) says
 * how few ²⁹⁴Og atoms have been observed and that fission is not modelled.
 * The beam_target card (task 15.14) states its beam as the Wasm_Build's
 * scene meta gives it, has no clock (Auto) and marks both factors.
 * **Validates: Requirements 20.1, 20.2, 31.7, 33.5, 43.5, 43.6, 57.1, 57.2, 57.6, 57.7**
 */
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXPERIMENT_CATALOG,
  LAB_CATEGORIES,
  getExperiment,
} from "./experimentCatalog.js";
import {
  SUBATOMIC_CATEGORY,
  SUBATOMIC_EXPERIMENTS,
} from "./experimentCatalogSubatomic.js";
import { categoryIcon } from "../sim/labGallery.js";
import { scaleText } from "../sim/inspectorCompCapture.js";
import {
  FRAMES_PER_S,
  FS_PER_FRAME,
} from "../pages/sandbox/sandboxFieldUnits.js";
import { buildCli, runSim } from "../../scripts/lib/cli.js";
import * as kernel from "../vendor/wasm-kernel/wasm_kernel.js";

const text = (/** @type {unknown} */ v) =>
  typeof v === "string" && v.trim().length > 0;
/** Missing display fields of an entry (the Phase A rules of experimentCatalog.test.js). */
const missing = (/** @type {any} */ e) =>
  ["id", "name", "layman", "equation", "desc", "icon", "dH"]
    .filter((f) => !text(e[f]))
    .concat(
      Array.isArray(e.tags) && e.tags.length && e.tags.every(text)
        ? []
        : ["tags"],
    )
    .concat(e.layman?.length > 40 ? ["layman ≤ 40"] : [])
    .map((f) => `${e.id}: ${f}`);

/** Scene_Catalog ids with the Subatomic_Layer flag on, from the Rust source. */
function optedInScenes() {
  const rs = readFileSync(
    new URL("../../wasm-kernel/src/scenes.rs", import.meta.url),
    "utf8",
  );
  return [...rs.matchAll(/SceneDef\{id:"(\w+)"[^}]*?subatomic:true/g)].map(
    (m) => m[1],
  );
}

/** @type {Set<string>} */
let sceneIds = new Set();
before(async () => {
  await buildCli();
  const { code, stdout, stderr } = await runSim(["--list-scenes"]);
  assert.equal(code, 0, stderr);
  sceneIds = new Set(JSON.parse(stdout));
});

test("every Subatomic_Layer entry is a complete Lab_Experiment of an opted-in scene", () => {
  assert.ok(SUBATOMIC_EXPERIMENTS.length > 0);
  assert.deepEqual(SUBATOMIC_EXPERIMENTS.flatMap(missing), []);
  for (const e of SUBATOMIC_EXPERIMENTS)
    assert.ok(sceneIds.has(e.id), `${e.id}: a Scene_Catalog id`);
  // Nothing is triggered: the ops are the user's, so no expected_products.
  assert.ok(
    SUBATOMIC_EXPERIMENTS.every((e) => !e.trigger && !e.expected_products),
  );
  assert.deepEqual(
    SUBATOMIC_EXPERIMENTS.map((e) => e.id),
    optedInScenes(),
    "the split holds exactly the scenes with subatomic: true, in catalog order",
  );
  for (const e of SUBATOMIC_EXPERIMENTS) {
    assert.equal(e.category, SUBATOMIC_CATEGORY, e.id);
    assert.equal(getExperiment(e.id), e, e.id);
    assert.equal(
      EXPERIMENT_CATALOG.filter((x) => x.id === e.id).length,
      1,
      e.id,
    );
  }
});

/** A reference JSON document. @param {string} file */
const reference = (file) =>
  JSON.parse(
    readFileSync(new URL(`../../reference/${file}`, import.meta.url), "utf8"),
  );
/**
 * The half-life of a nuclide id, from its Detailed_Tier entry, else its
 * Full_Tier row (superheavy_chain's ²⁸⁶Fl, task 13.7).
 * @param {string} id  `Fl-286`
 */
function nuclide(id) {
  const e = reference('nuclides.subatomic.v1.json').nuclides.find((/** @type {any} */ x) => x.id === id); // prettier-ignore
  if (e) return e;
  const [sym, a] = id.split("-");
  const r = reference('nuclides.full.v1.json').nuclides.find((/** @type {any[]} */ x) => x[3] === `${a}${sym}`); // prettier-ignore
  return (
    r && { half_life: { value: r[7][0], unit: r[7][1] }, half_life_s: r[7][3] }
  );
}

test("a scene clock in the catalog is the kernel’s, with its half-lives (task 3.11)", async () => {
  for (const e of SUBATOMIC_EXPERIMENTS) {
    // `qas_sim` prints the [decay] line, with the factor, for a scene with its own clock only.
    const { code, stderr } = await runSim([e.id, "1", "--no-timing"]);
    assert.equal(code, 0, stderr);
    const kernel = stderr.match(/^\[decay\] decay_scale=(\S+) /m)?.[1];
    // And the [capture] line for a scene with its own Cross_Section_Scale (task 3.33),
    // which the card states with an Illustrative_Marker.
    const xs = stderr.match(/^\[capture\] xs_scale=(\S+) /m)?.[1];
    if (!e.crossSection)
      assert.equal(xs, undefined, `${e.id}: the tabulated cross sections`);
    else {
      assert.equal(
        Number(xs),
        e.crossSection.scale,
        `${e.id}: the k the kernel sets at load`,
      );
      assert.match(e.marker?.text, new RegExp(`cross sections ×${scaleText(e.crossSection.scale)}$`), e.id); // prettier-ignore
      assert.match(e.marker.why, /illustrative/, e.id);
    }
    if (!e.decayClock) {
      // The real half-lives: no [decay] line, or factor 1 from a SCENE_LAYERS row that
      // sets another scale (beam_target, task 15.14), whose card marks Auto's clock.
      assert.ok(
        kernel === undefined || Number(kernel) === 1,
        `${e.id}: the real half-lives`,
      );
      if (e.crossSection)
        assert.match(e.marker.text, /^decay clock Auto · /, e.id);
      else if (e.thermalExcitation)
        assert.match(
          e.marker?.why,
          /collision probability is illustrative/,
          e.id,
        );
      else if (e.xrayTube)
        assert.match(
          e.marker?.why,
          /Kα and Kβ energies are sourced.*illustrative/,
          e.id,
        );
      else assert.equal(e.marker, undefined, `${e.id}: nothing to mark`);
      continue;
    }
    const { scale, nuclide: id, halfLife, shownS } = e.decayClock;
    assert.equal(
      Number(kernel),
      scale,
      `${e.id}: the factor the kernel sets at load`,
    );
    // The card marks the clock illustrative too (task 3.16).
    assert.ok(
      e.marker?.text.startsWith(`decay clock ×${scaleText(scale)}`),
      `${e.id}: marked`,
    );
    assert.match(e.marker.why, new RegExp(`${scaleText(scale)} times faster.*about ${shownS} s at 1× speed.*illustrative`), e.id); // prettier-ignore
    const n = nuclide(id);
    assert.equal(
      halfLife,
      `${n.half_life.value} ${n.half_life.unit}`,
      `${e.id}: NUBASE2020 ${id}`,
    );
    const shown = n.half_life_s / scale / (FS_PER_FRAME * 1e-15 * FRAMES_PER_S);
    assert.ok(
      Math.abs(shown / shownS - 1) < 0.02,
      `${e.id}: ${id} shows t½ ${shown.toFixed(2)} s`,
    );
    assert.ok(
      e.desc.includes(`${scaleText(scale)} times faster`),
      `${e.id}: the card names the factor`,
    );
    assert.ok(
      e.desc.includes(`about ${shownS} s at 1× speed`),
      `${e.id}: and the shown half-life`,
    );
  }
});

test("the superheavy_chain card: a thought experiment, and fission is not modelled (task 13.7)", () => {
  const e = getExperiment("superheavy_chain");
  assert.equal(e?.layman, "Watch the heaviest element decay");
  assert.ok(e.desc.includes('About five ²⁹⁴Og atoms have ever been observed, so these twelve are a thought experiment.')); // prettier-ignore
  assert.ok(e.desc.includes('In nature the chain ends when ²⁸⁶Fl or ²⁸²Cn splits by fission. Fission is not modelled here, so ²⁸²Cn stays.')); // prettier-ignore
  assert.deepEqual(e.decayClock, {
    scale: 1.44e11,
    nuclide: "Fl-286",
    halfLife: "130 ms",
    shownS: 10,
  });
  assert.equal(e.equation, "²⁹⁴Og → ²⁹⁰Lv + α → ²⁸⁶Fl + 2α → ²⁸²Cn + 3α");
  // ΔH is −Q of the three α steps (AME2020 Q_α 11867.3, 10996.8, 10355.1 keV), to 5 digits.
  const q = [
    [118, 176],
    [116, 174],
    [114, 172],
  ].reduce((s, [z, n]) => {
    // prettier-ignore
    const r = reference('nuclides.full.v1.json').nuclides.find((/** @type {any[]} */ x) => x[0] === z && x[1] === n && x[2] === 0); // prettier-ignore
    return s + r[9].find((/** @type {any[]} */ m) => m[0] === "A")[5];
  }, 0);
  assert.equal(
    Number(e.dH.replace("−", "-")),
    -Number((q * 1e3 * 96.48533212).toPrecision(5)),
  );
});

test("the beam_target card: an empty box, its beam as the kernel emits it, and Auto (task 15.14)", () => {
  const e = getExperiment("beam_target");
  kernel.initSync({ module: readFileSync(new URL('../vendor/wasm-kernel/wasm_kernel_bg.wasm', import.meta.url)) }); // prettier-ignore
  const m = JSON.parse(kernel.wasm_get_scene_meta("beam_target"));
  const ig = m.ignition;
  assert.deepEqual(
    [m.n_atoms, ig.type, ig.mode, ig.el_a, ig.count],
    [0, "beam", "thermal", 4, 1],
  );
  assert.deepEqual([ig.pos, ig.dir, ig.radius], [[60, 600, 0], [1, 0, 0], 100]);
  // Where the beam comes from (task 15.11's sentence), its rate, kT at 298 K and width.
  assert.ok(e.desc.includes("marked block at the left edge of the box"));
  assert.ok(
    e.desc.includes(`every ${ig.frames / FRAMES_PER_S} s at 1× speed`),
    e.desc,
  );
  assert.equal(((m.bath_temp * 8.617333262e-5) / 1e-3).toFixed(0), "26");
  assert.ok(e.desc.includes('about 26 meV') && e.desc.includes(`a beam ${(2 * ig.radius) / 1e3} nm wide`)); // prettier-ignore
  assert.ok(e.desc.includes("Scene beam toggle") && e.desc.includes("Auto"));
  // No clock of its own, so the page selects Auto (OD19); both factors marked (Req 57.7).
  assert.equal(e.decayClock, undefined);
  assert.deepEqual(e.crossSection, { scale: 1e8 });
  assert.equal(e.marker.text, "decay clock Auto · cross sections ×10⁸");
  assert.match(
    e.marker.why,
    /Auto.*illustrative.*10⁸ times the measured ones.*illustrative/,
  );
});

test("the xray_tube card and meta name its copper target, beam, spectrum and palette (task 7.6)", () => {
  const e = getExperiment("xray_tube");
  const m = JSON.parse(kernel.wasm_get_scene_meta("xray_tube"));
  assert.deepEqual([m.n_atoms, m.ignition.type, m.ignition.el_a, m.ignition.mode], [25, 'beam', 1, 'mono']); // prettier-ignore
  assert.deepEqual(
    [m.ignition.energy_kj, m.ignition.count, m.ignition.frames],
    [100, 1, 1],
  );
  assert.ok(
    e.desc.includes("bremsstrahlung continuum") &&
      e.desc.includes("Kα and Kβ lines"),
  );
  assert.ok(
    e.desc.includes("Energy shows the same photon births on its energy axis"),
  );
  assert.ok(e.desc.includes("labelled cyan-white X-ray stand-in palette"));
  assert.match(e.marker?.why ?? '', /Kα and Kβ energies are sourced.*100 pm.*cross sections.*5×10⁸.*85:15.*uniform bremsstrahlung.*illustrative/); // prettier-ignore
});

test("the Atoms & nuclei category sits before Validation with its own glyph", () => {
  const at = LAB_CATEGORIES.indexOf(SUBATOMIC_CATEGORY);
  assert.equal(at, LAB_CATEGORIES.indexOf("Molecules") + 1);
  assert.equal(LAB_CATEGORIES.at(-1), "Validation");
  assert.equal(categoryIcon(SUBATOMIC_CATEGORY), "category-atoms-nuclei");
});
