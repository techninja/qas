/**
 * The Stopping_Table (subatomic-expansion task 3.27, Req 34.2, 7.4, 7.5):
 * the readers of the NIST ESTAR, PSTAR and ASTAR text output and the PDG
 * air page, the committed JSON with its counts, sources and spot values,
 * the Range_Scale rule, the include and the page copy as projections of the
 * JSON, and each kind of defect reported with the row it names.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  numberRows,
  parseApstar,
  parseEstar,
  parsePdgAir,
  preLines,
} from "./parseStopping.js";
import { COL, TABLES, rangeScaleDefault } from "./stoppingAssemble.js";
import { validateStopping } from "./stoppingValidate.js";
import { stoppingOutputs } from "./stopping.js";
import {
  STOPPING_INC_PATH,
  STOPPING_JSON_PATH,
  STOPPING_PAGE_PATH,
} from "./sourcesStopping.js";
import {
  STOPPING,
  RANGE_SCALE_DEFAULT,
  AIR_DENSITY_G_CM3,
} from "../../../src/data/stopping.js";

const text = readFileSync(STOPPING_JSON_PATH, "utf8");
const fresh = () => JSON.parse(text);
const at = (/** @type {string[][]} */ rows, /** @type {string} */ t) =>
  rows.find((r) => r[0] === t);

test("the readers: the <pre> rows, the headers, the PDG radiation length", () => {
  const pre = (/** @type {string[]} */ l) =>
    `<html><pre> ${l.join("<br>")}</pre><hr></html>`;
  const estar = pre([
    "Electrons in  AIR, DRY (NEAR SEA LEVEL)",
    " ",
    "Density, g/cm3     I, eV",
    "1.2048E-03        85.7",
    "1.000E-02  1.975E+01  3.897E-03  1.976E+01  2.884E-04  1.082E-04  0.000E+00",
    "1.250E-02  1.663E+01  3.921E-03  1.663E+01  4.269E-04  1.299E-04  0.000E+00",
  ]);
  const e = parseEstar(estar);
  assert.deepEqual([e.density, e.mean_excitation_ev, e.rows.length, e.rows[1][4]], ['1.2048E-03', '85.7', 2, '4.269E-04']); // prettier-ignore
  assert.deepEqual(
    preLines("<pre>a<br>\n<br> b</pre>"),
    ["a", "b"],
    "blank lines dropped",
  );
  assert.throws(
    () => numberRows(["1.000E-02  1.975E+01"], 7),
    /row of 2 values/,
  );
  assert.throws(
    () => parseEstar(estar.replace("2.884E-04", "9.884E-04")),
    /does not rise/,
  );
  assert.throws(
    () => parseEstar(estar.replace("AIR, DRY", "WATER")),
    /not the AIR, DRY/,
  );
  const waterEstar = estar.replace(
    "AIR, DRY (NEAR SEA LEVEL)",
    "WATER, LIQUID",
  );
  assert.equal(parseEstar(waterEstar, "WATER, LIQUID").rows.length, 2);
  const head = [
    "PROTON STOPPING POWER AND RANGE",
    "AIR (dry, near sea level)",
    "T    STOP(e)    STOP(n)    STOP(t)   RANGE(c)   RANGE(p)  DETOUR",
  ];
  const p = parseApstar(pre([...head, '1.000E-03  1.197E+02  2.163E+01  1.414E+02  9.857E-06  3.257E-06  0.3304']), 'PROTON'); // prettier-ignore
  assert.deepEqual(p.rows, [['1.000E-03', '1.197E+02', '2.163E+01', '1.414E+02', '9.857E-06', '3.257E-06', '0.3304']]); // prettier-ignore
  assert.equal(parseApstar(pre([head[0], 'ARGON', head[2], '1.000E-03  1.197E+02  2.163E+01  1.414E+02  9.857E-06  3.257E-06  0.3304']), 'PROTON', 'ARGON').rows.length, 1); // prettier-ignore
  assert.throws(
    () => parseApstar(pre(head), "ALPHA PARTICLE"),
    /unexpected title/,
  );
  const pdg = 'Atomic and nuclear properties of air (dry, 1 atm) <td> Density <td><font x>  \n 1.205E-03</td> <tr><td>Radiation length</td>\n<td><font color="x">  \n  36.62\n<td>g cm<sup>-2</sup></td>'; // prettier-ignore
  assert.deepEqual(parsePdgAir(pdg), {
    x0_g_cm2: "36.62",
    density: "1.205E-03",
  });
});

test("the committed JSON: cited dry air, water and argon with spot values", () => {
  const doc = fresh();
  assert.deepEqual(validateStopping(doc), []);
  assert.deepEqual(doc.counts, {
    electron: 81,
    proton: 132,
    alpha: 121,
    water_electron: 81,
    water_alpha: 121,
    argon_electron: 81,
    argon_alpha: 121,
  });
  assert.deepEqual(Object.keys(doc.sources), ['estar', 'pstar', 'astar', 'pdg_air', 'estar_water', 'astar_water', 'estar_argon', 'astar_argon']); // prettier-ignore
  assert.equal(doc.sources.pstar.form, "prog=PSTAR&matno=104&ShowDefault=on");
  assert.equal(doc.sources.estar_water.form, "matno=276&ShowDefault=on");
  assert.equal(
    doc.sources.astar_argon.form,
    "prog=ASTAR&matno=018&ShowDefault=on",
  );
  assert.deepEqual(
    [doc.material.density_g_cm3, doc.material.x0_g_cm2],
    ["1.2048E-03", "36.62"],
  );
  assert.deepEqual([doc.materials.water.density_g_cm3, doc.materials.argon.density_g_cm3], ['1.0000E+00', '1.6620E-03']); // prettier-ignore
  // Dry-air task 3.27 values remain exact; task 7.2 adds the NIST material rows.
  assert.deepEqual(at(doc.electron, '1.000E-01').slice(0, 5), ['1.000E-01', '3.633E+00', '4.222E-03', '3.637E+00', '1.623E-02']); // prettier-ignore
  assert.equal(at(doc.proton, "1.000E+00")[COL.RANGE], "2.867E-03");
  assert.equal(at(doc.alpha, "5.000E+00")[COL.RANGE], "4.368E-03");
  assert.deepEqual(at(doc.water_electron, '1.000E-01').slice(0, 5), ['1.000E-01', '4.115E+00', '4.228E-03', '4.119E+00', '1.431E-02']); // prettier-ignore
  assert.deepEqual(at(doc.argon_electron, '1.000E-01').slice(0, 5), ['1.000E-01', '2.917E+00', '1.000E-02', '2.927E+00', '2.042E-02']); // prettier-ignore
  assert.equal(at(doc.argon_alpha, "5.000E+00")[COL.RANGE], "6.540E-03");
  const peak = doc.alpha.reduce((a, r) =>
    Number(r[COL.S_ION]) > Number(a[COL.S_ION]) ? r : a,
  );
  assert.equal(
    peak[COL.T],
    "7.000E-01",
    "the alpha stopping power peaks at 0.7 MeV",
  );
  assert.match(
    doc.illustrative,
    /secondary-electron production are illustrative/,
  );
});

test("the Range_Scale rule: a 5 MeV α ends a quarter of a 2000 pm box from its start", () => {
  const doc = fresh();
  const rs = rangeScaleDefault(doc.alpha, doc.material.density_g_cm3);
  assert.equal(rs.text, "7.25e7");
  assert.equal(doc.range_scale.default, "7.25e7");
  assert.ok(Math.abs(rs.range_pm - 500) < 0.1, `${rs.range_pm}`);
  assert.equal(RANGE_SCALE_DEFAULT, 7.25e7);
  const bad = { ...doc, range_scale: { ...doc.range_scale, default: "7e7" } };
  assert.match(
    validateStopping(bad).join(),
    /range_scale: 7e7 ≠ the rule's 7\.25e7/,
  );
});

test("the include and the page copy are the JSON projected", () => {
  const doc = fresh();
  for (const [path, want] of stoppingOutputs(doc))
    assert.equal(readFileSync(path, "utf8"), want, path);
  const inc = readFileSync(STOPPING_INC_PATH, "utf8");
  for (const kind of Object.keys(TABLES)) {
    const K = kind.toUpperCase();
    const block = inc
      .slice(inc.indexOf(`pub static STAR_${K}:`))
      .split("];")[0];
    const tuples = [...block.matchAll(/^ {4}\(([^)]*)\),$/gm)].map((m) =>
      m[1].split(", ").map(Number),
    );
    const want = doc[kind].map((/** @type {string[]} */ r) => [COL.T, COL.S_ION, COL.S_TOTAL, COL.RANGE].map((c) => Number(r[c]))); // prettier-ignore
    assert.deepEqual(tuples, want, `${kind} include rows`);
    if (STOPPING[kind]) {
      const t = STOPPING[kind];
      assert.deepEqual([[...t.tMev], [...t.sIon], [...t.sTotal], [...t.range]], [0, 1, 2, 3].map((k) => want.map((r) => r[k]))); // prettier-ignore
    }
  }
  assert.match(inc, /^pub const RANGE_SCALE_DEFAULT: f64 = 7\.25e7;$/m);
  assert.equal(AIR_DENSITY_G_CM3, 1.2048e-3);
  assert.ok(
    readFileSync(STOPPING_PAGE_PATH, "utf8").startsWith("/**\n * @generated"),
  );
});

test("defects are named", () => {
  const doc = fresh();
  doc.sources.astar.sha256 = "";
  doc.electron[3] = [...doc.electron[3]];
  doc.electron[3][COL.RANGE] = "1.000E-05";
  doc.proton.pop();
  const errs = validateStopping(doc).join("\n");
  assert.match(
    errs,
    /source astar: citation, DOI, URL, date or SHA-256 missing/,
  );
  assert.match(errs, /electron row 3: energy or range does not rise/);
  assert.match(errs, /proton: 131 rows/);
});
