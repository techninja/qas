#!/usr/bin/env node
/**
 * Build the committed subatomic Reference_Tables and generated projections.
 *
 * Usage: no flag fetches missing sources; `--offline` uses the cache only;
 * `--refresh` downloads all remote sources again. Raw files and their
 * manifest live in `.check/tables/subatomic/sources/`. The build validates
 * every assembled table before writing anything. It covers the Detailed and
 * Full Nuclide tiers, ionization, capture, stopping, spectra, and X-ray lines.
 * @module scripts/tables/subatomic/build
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { reportBuild } from "./buildReport.js";
import { assemble, serialize, sourceFiles } from "./assemble.js";
import {
  captureJsonFromSources,
  captureOutputs,
  groundStateKeys,
} from "./capture.js";
import { validateCapture } from "./captureValidate.js";
import { emitJs, JS_PATH } from "./emitJs.js";
import { emitRust } from "./emitRust.js";
import { fullJsonFromSources, fullOutputs } from "./fullTier.js";
import { validateFull } from "./fullValidate.js";
import { ionJsonFromSources, ionOutputs } from "./ionTier.js";
import { validateIon } from "./ionValidate.js";
import {
  INC_PATH,
  JSON_PATH,
  cached,
  fetchSources,
  readManifest,
  readSource,
} from "./sources.js";
import * as F from "./sourcesFull.js";
import { CAPTURE_JSON_PATH, fetchNcnr, ncnrCached } from "./sourcesCapture.js";
import { ION_JSON_PATH, fetchNist, nistCached } from "./sourcesIon.js";
import {
  STOPPING_JSON_PATH,
  fetchStopping,
  stoppingCached,
} from "./sourcesStopping.js";
import {
  SPECTRA_JSON_PATH,
  fetchSpectra,
  spectraCached,
} from "./sourcesSpectra.js";
import { XRAY_JSON_PATH, fetchXray, xrayCached } from "./sourcesXray.js";
import { spectraJsonFromSources, spectraOutputs } from "./spectra.js";
import { validateSpectra } from "./spectraValidate.js";
import { stoppingJsonFromSources, stoppingOutputs } from "./stopping.js";
import { validateStopping } from "./stoppingValidate.js";
import { validate } from "./validate.js";
import { xrayJsonFromSources, xrayOutputs } from "./xray.js";
import { validateXray } from "./xrayValidate.js";
const offline = process.argv.includes("--offline");
const refresh = process.argv.includes("--refresh");
const names = new Set(sourceFiles().map((f) => f.file));
const files = [
  ...sourceFiles(),
  ...F.fullSourceFiles().filter((f) => !names.has(f.file)),
];
if (offline) {
  if (
    !cached(files.map((f) => f.file)) ||
    !nistCached() ||
    !ncnrCached() ||
    !stoppingCached() ||
    !spectraCached() ||
    !xrayCached()
  ) {
    console.error(
      "build: --offline but sources are not cached; run without --offline once",
    );
    process.exit(1);
  }
} else {
  fetchSources(files, { refresh });
  fetchNist({ refresh });
  fetchNcnr({ refresh });
  fetchStopping({ refresh });
  fetchSpectra({ refresh });
  fetchXray({ refresh });
}
const doc = assemble(readSource, readManifest());
const fullText = fullJsonFromSources(readSource, readManifest(), doc);
const full = JSON.parse(fullText);
const ionText = ionJsonFromSources();
const ion = JSON.parse(ionText);
const capText = captureJsonFromSources(full);
const cap = JSON.parse(capText);
const stopText = stoppingJsonFromSources();
const stop = JSON.parse(stopText);
const spectraText = spectraJsonFromSources();
const spectra = JSON.parse(spectraText);
const xrayText = xrayJsonFromSources();
const xray = JSON.parse(xrayText);
const errs = [
  ...validate(doc),
  ...validateFull(full, doc),
  ...validateIon(ion),
  ...validateCapture(cap, groundStateKeys(full)),
  ...validateStopping(stop),
  ...validateSpectra(spectra),
  ...validateXray(xray),
];
if (errs.length) {
  for (const e of errs) console.error(`  ✗ ${e}`);
  console.error(`build: ${errs.length} problem(s); nothing written`);
  process.exit(1);
}
const out = fullOutputs(full, doc);
mkdirSync(dirname(INC_PATH), { recursive: true });
writeFileSync(JSON_PATH, serialize(doc));
writeFileSync(INC_PATH, emitRust(doc));
writeFileSync(JS_PATH, emitJs(doc));
writeFileSync(F.FULL_JSON_PATH, fullText);
writeFileSync(F.FULL_BIN_PATH, out.bin);
writeFileSync(F.FULL_INC_PATH, out.inc);
writeFileSync(F.FULL_PAGE_PATH, out.page);
writeFileSync(ION_JSON_PATH, ionText);
for (const [path, text] of ionOutputs(ion)) writeFileSync(path, text);
writeFileSync(CAPTURE_JSON_PATH, capText);
for (const [path, text] of captureOutputs(cap)) writeFileSync(path, text);
writeFileSync(STOPPING_JSON_PATH, stopText);
for (const [path, text] of stoppingOutputs(stop)) writeFileSync(path, text);
writeFileSync(SPECTRA_JSON_PATH, spectraText);
for (const [path, text] of spectraOutputs(spectra)) writeFileSync(path, text);
writeFileSync(XRAY_JSON_PATH, xrayText);
for (const [path, text] of xrayOutputs(xray)) writeFileSync(path, text);
reportBuild({
  doc,
  full,
  ion,
  capture: cap,
  stopping: stop,
  spectra,
  xray,
  fullOutput: out,
});
