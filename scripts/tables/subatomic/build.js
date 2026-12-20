#!/usr/bin/env node
/**
 * Nuclide_Table build (subatomic-expansion task 1.4, design D8, Req 7.1, 7.4).
 *
 * Usage:
 *   node scripts/tables/subatomic/build.js            # fetch missing sources, write JSON + include
 *   node scripts/tables/subatomic/build.js --offline  # use the cache only (no network)
 *   node scripts/tables/subatomic/build.js --refresh  # download every source again
 *
 * Fetches AME2020 (mass_1.mas20, rct1.mas20), NUBASE2020 (nubase_4.mas20)
 * and the ENSDF decay radiations of each radioactive Nuclide (IAEA LiveChart
 * `decay_rads`) with `/usr/bin/curl -sL -o` into
 * `.check/tables/subatomic/sources/` (git-ignored, not committed; a file
 * already cached is not fetched again, so with a full cache the build runs
 * without the network), then writes `reference/nuclides.subatomic.v1.json`,
 * `wasm-kernel/src/tables/nuclides.inc` and the page module
 * `src/data/nuclides.js` (task 1.13), and the Full_Tier (task 11.1, with
 * AME2020 rct2_1.mas20): `reference/nuclides.full.v1.json`,
 * `wasm-kernel/src/tables/nuclides_full.{bin,inc}` and
 * `src/data/nuclidesFull.json`; and the Ionization_Table (task 3.17, the
 * NIST ASD CSV and the committed Ning–Lu transcription):
 * `reference/ionization.subatomic.v1.json`, `ionization.inc` and
 * `src/data/ionization*.js`; and the Capture_Table (task 3.22, the NCNR
 * page of Sears 1992): `reference/capture.subatomic.v1.json` and
 * `capture.inc`; and the Stopping_Table (task 3.27, the NIST ESTAR, PSTAR
 * and ASTAR text output for dry air, POSTed, and the PDG air page):
 * `reference/stopping.subatomic.v1.json`, `stopping.inc` and
 * `src/data/stopping.js`; and the Spectral_Table (task 5.1, neutral-atom
 * strong-line pages from the NIST Handbook, with hydrogen marked Rydberg):
 * `reference/spectra.subatomic.v1.json` and `spectra.inc`. Exits 1 when a
 * table fails its checks (missing source or required uncertainty, missing
 * daughter, broken conservation, tier disagreement, an EA sanity rule, a
 * capture row that differs from its page text), writing nothing.
 * @module scripts/tables/subatomic/build
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { assemble, serialize, sourceFiles } from './assemble.js';
import { captureJsonFromSources, captureOutputs, groundStateKeys } from './capture.js';
import { validateCapture } from './captureValidate.js';
import { emitJs, JS_PATH } from './emitJs.js';
import { emitRust } from './emitRust.js';
import { fullJsonFromSources, fullOutputs } from './fullTier.js';
import { validateFull } from './fullValidate.js';
import { ionJsonFromSources, ionOutputs } from './ionTier.js';
import { validateIon } from './ionValidate.js';
import { INC_PATH, JSON_PATH, cached, fetchSources, readManifest, readSource } from './sources.js';
import * as F from './sourcesFull.js';
import { CAPTURE_JSON_PATH, fetchNcnr, ncnrCached } from './sourcesCapture.js';
import { ION_JSON_PATH, fetchNist, nistCached } from './sourcesIon.js';
import { STOPPING_JSON_PATH, fetchStopping, stoppingCached } from './sourcesStopping.js';
import {
  SPECTRA_JSON_PATH,
  fetchSpectra,
  spectraCached,
} from './sourcesSpectra.js';
import { spectraJsonFromSources, spectraOutputs } from './spectra.js';
import { validateSpectra } from './spectraValidate.js';
import { stoppingJsonFromSources, stoppingOutputs } from './stopping.js';
import { validateStopping } from './stoppingValidate.js';
import { validate } from './validate.js';
const offline = process.argv.includes('--offline');
const refresh = process.argv.includes('--refresh');
const names = new Set(sourceFiles().map((f) => f.file));
const files = [...sourceFiles(), ...F.fullSourceFiles().filter((f) => !names.has(f.file))];
if (offline) {
  if (
    !cached(files.map((f) => f.file)) ||
    !nistCached() ||
    !ncnrCached() ||
    !stoppingCached() ||
    !spectraCached()
  ) {
    console.error('build: --offline but sources are not cached; run without --offline once');
    process.exit(1);
  }
} else {
  fetchSources(files, { refresh });
  fetchNist({ refresh });
  fetchNcnr({ refresh });
  fetchStopping({ refresh });
  fetchSpectra({ refresh });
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
const errs = [
  ...validate(doc),
  ...validateFull(full, doc),
  ...validateIon(ion),
  ...validateCapture(cap, groundStateKeys(full)),
  ...validateStopping(stop),
  ...validateSpectra(spectra),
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
const radioactive = doc.nuclides.filter((e) => !e.stable).length;
console.log(
  `build: ${doc.nuclides.length} nuclides (${radioactive} radioactive) → ${JSON_PATH}, ${INC_PATH}, ${JS_PATH}`,
);
const c = full.counts;
const k = ion.counts;
console.log(
  `build: Ionization_Table ${k.nist_values} NIST values of ${k.stages} stages (${k.estimated} estimated), EA ${k.ea_bound} bound, ${k.ea_unbound} unbound, ${k.ea_unlisted} unlisted → ${ION_JSON_PATH}, ionization.inc, src/data/ionization*.js`,
);
const p = cap.counts;
console.log(
  `build: Capture_Table ${p.nuclides} nuclides (${p.with_uncertainty} with an uncertainty, ${p.limits} limits; np ${p.channels.np}, na ${p.channels.na}, nf ${p.channels.nf}), ${p.natural_elements} natural rows → ${CAPTURE_JSON_PATH}, capture.inc`,
);
const q = stop.counts;
console.log(
  `build: Stopping_Table ${q.electron} electron, ${q.proton} proton, ${q.alpha} alpha rows; Range_Scale default ${stop.range_scale.default} → ${STOPPING_JSON_PATH}, stopping.inc, src/data/stopping.js`,
);
console.log(
  `build: Spectral_Table ${spectra.counts.elements} elements (${spectra.counts.lines} NIST lines; hydrogen Rydberg) → ${SPECTRA_JSON_PATH}, spectra.inc`,
);
console.log(
  `build: Full_Tier ${c.entries} nuclides (${c.ground_states} ground states, ${c.isomers} isomers, ${c.unbound} unbound, ${c.modes} modes) → ${F.FULL_JSON_PATH}, ${F.FULL_BIN_PATH} (${out.bin.length} B), ${F.FULL_INC_PATH}, ${F.FULL_PAGE_PATH}`,
);
