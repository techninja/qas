#!/usr/bin/env node
/**
 * Nuclide_Table check (subatomic-expansion task 1.4, Req 7.4, 7.5, 7.6,
 * Property 9). Runs in the Check_Command `spec` stage as the `tables`
 * extension of clearstack.spec.js (`node scripts/spec.js tables`).
 *
 *   1. `validate` the committed JSON: every entry cited, with the
 *      uncertainty of its mass, half-life and Q-values; every daughter in the
 *      table; nucleon number and charge conserved; Q-values match the masses.
 *   2. Regenerate the Rust include in memory from the JSON and compare it
 *      with `wasm-kernel/src/tables/nuclides.inc`, and the page module
 *      likewise with `src/data/nuclides.js` (task 1.13).
 *   3. When the raw sources are cached, rebuild the JSON from them in memory
 *      and compare it with the committed file (skipped, and said so, when
 *      they are not: this check never needs the network).
 *   4. The Full_Tier (task 11.1, `fullCheck.js`): the same three steps for
 *      `reference/nuclides.full.v1.json`, `nuclides_full.{bin,inc}` and
 *      `src/data/nuclidesFull.json`, plus its agreement with the
 *      Detailed_Tier and its Q-values against the AME2020 masses.
 *   5. The Ionization_Table (task 3.17, `ionTier.js`): sources, uncertainties,
 *      marks and the EA sanity rules; `ionization.inc` and the page modules
 *      against the JSON; the JSON against a rebuild from the cached NIST CSV
 *      and the committed Ning–Lu transcription.
 *   6. The Capture_Table (task 3.22, `capture.js`): sources, each row
 *      against its page text, the channel marks and the Full_Tier ground
 *      states; `capture.inc` against the JSON; the JSON against a rebuild
 *      from the cached NCNR page.
 *   7. The Stopping_Table (task 3.27, `stopping.js`): sources, rows and the
 *      Range_Scale rule; `stopping.inc` and `src/data/stopping.js` against
 *      the JSON; the JSON against a rebuild from the cached NIST and PDG pages.
 *   8. The Spectral_Table (task 5.1, `spectra.js`): citations and the NIST
 *      line references; `spectra.inc` against the JSON; the JSON against a
 *      rebuild from the cached neutral-atom strong-line pages.
 *   9. The Xray_Table (task 7.1, `xray.js`): cited and explicitly flagged
 *      Kα1/Kβ1 energies; `xray.inc` against the JSON; the JSON against the
 *      committed booklet transcription and cached source metadata.
 *
 * Exits 1 on any problem, printing each with the entry id.
 * @module scripts/tables/subatomic/check
 */
import { existsSync, readFileSync } from "node:fs";
import { relative } from "node:path";
import { assemble, serialize, sourceFiles } from "./assemble.js";
import { checkCapture } from "./capture.js";
import { emitJs, JS_PATH } from "./emitJs.js";
import { emitRust } from "./emitRust.js";
import { checkFull } from "./fullCheck.js";
import { checkIon } from "./ionTier.js";
import { checkSpectra } from "./spectra.js";
import { checkStopping } from "./stopping.js";
import { checkXray } from "./xray.js";
import {
  INC_PATH,
  JSON_PATH,
  ROOT,
  cached,
  readManifest,
  readSource,
} from "./sources.js";
import { FULL_JSON_PATH } from "./sourcesFull.js";
import { validate } from "./validate.js";
/** First differing line of two texts, as `line N: "a" ≠ "b"`. */
function firstDiff(/** @type {string} */ a, /** @type {string} */ b) {
  const x = a.split("\n"),
    y = b.split("\n");
  const k = x.findIndex((l, i) => l !== y[i]);
  const i = k < 0 ? Math.min(x.length, y.length) : k;
  return `line ${i + 1}: ${JSON.stringify(x[i] ?? "<end>")} ≠ ${JSON.stringify(y[i] ?? "<end>")}`;
}
const rel = (/** @type {string} */ p) => relative(ROOT, p);
const errs = [];
if (!existsSync(JSON_PATH)) errs.push(`${rel(JSON_PATH)} missing`);
else {
  const text = readFileSync(JSON_PATH, "utf8");
  const doc = JSON.parse(text);
  errs.push(...validate(doc));
  const inc = existsSync(INC_PATH) ? readFileSync(INC_PATH, "utf8") : null;
  const want = emitRust(doc);
  if (inc === null) errs.push(`${rel(INC_PATH)} missing`);
  else if (inc !== want)
    errs.push(
      `${rel(INC_PATH)} differs from the JSON source (${firstDiff(inc, want)})`,
    );
  const js = existsSync(JS_PATH) ? readFileSync(JS_PATH, "utf8") : null;
  const wantJs = emitJs(doc);
  if (js === null) errs.push(`${rel(JS_PATH)} missing`);
  else if (js !== wantJs)
    errs.push(
      `${rel(JS_PATH)} differs from the JSON source (${firstDiff(js, wantJs)})`,
    );
  const files = sourceFiles().map((f) => f.file);
  if (cached(files)) {
    const fresh = serialize(assemble(readSource, readManifest()));
    if (fresh !== text)
      errs.push(
        `${rel(JSON_PATH)} differs from a rebuild from the cached sources (${firstDiff(text, fresh)})`,
      );
  } else {
    console.log(
      "check: raw sources not cached; JSON-from-sources comparison skipped (build.js fetches them)",
    );
  }
  errs.push(...checkFull(doc, { rel, firstDiff }));
}
errs.push(...checkIon({ rel, firstDiff }));
errs.push(...checkCapture({ rel, firstDiff }));
errs.push(...checkStopping({ rel, firstDiff }));
errs.push(...checkSpectra({ rel, firstDiff }));
errs.push(...checkXray({ rel, firstDiff }));
if (errs.length) {
  for (const e of errs) console.error(`  ✗ ${e}`);
  console.error(`check: ${errs.length} problem(s) in the Reference_Tables`);
  process.exit(1);
}
console.log(
  `check: Nuclide_Table OK (${rel(JSON_PATH)} ↔ ${rel(INC_PATH)}, ${rel(JS_PATH)})`,
);
console.log(
  `check: Full_Tier OK (${rel(FULL_JSON_PATH)} ↔ nuclides_full.{bin,inc}, nuclidesFull.json)`,
);
console.log(
  "check: Ionization_Table OK (ionization.subatomic.v1.json ↔ ionization.inc, ionization*.js)",
);
console.log(
  "check: Capture_Table OK (capture.subatomic.v1.json ↔ capture.inc, the NCNR page)",
);
console.log(
  "check: Stopping_Table OK (stopping.subatomic.v1.json ↔ stopping.inc, src/data/stopping.js, the NIST and PDG pages)",
);
console.log(
  "check: Spectral_Table OK (spectra.subatomic.v1.json ↔ spectra.inc, NIST ASD pages)",
);
console.log(
  "check: Xray_Table OK (xray.subatomic.v1.json ↔ xray.inc, X-Ray Data Booklet Table 1-2)",
);
