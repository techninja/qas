/**
 * The Stopping_Table pipeline (subatomic-expansion task 3.27, Req 34.2, 7.4,
 * 7.5; design Component 5 "Continuous slowing-down"), in the Capture_Table
 * pattern: the JSON from the cached NIST ESTAR, PSTAR and ASTAR pages and
 * the PDG air page, the kernel include and the page copy from the JSON, and
 * the check that regenerates all three in memory and fails on any
 * difference. The check never needs the network: without the cached pages
 * it still validates the JSON and its two copies, and says what it
 * skipped. `build.js` writes the files; `check.js` runs `checkStopping`.
 * @module scripts/tables/subatomic/stopping
 */
import { existsSync, readFileSync } from "node:fs";
import { parseApstar, parseEstar, parsePdgAir } from "./parseStopping.js";
import { assembleStopping, serializeStopping } from "./stoppingAssemble.js";
import { validateStopping } from "./stoppingValidate.js";
import { emitStoppingInc, emitStoppingPage } from "./emitStopping.js";
import { readManifest, readSource } from "./sources.js";
import * as S from "./sourcesStopping.js";

/** The JSON text from the cached pages. */
export function stoppingJsonFromSources() {
  const parsed = {
    electron: parseEstar(readSource(S.FORMS.electron.file)),
    proton: parseApstar(readSource(S.FORMS.proton.file), "PROTON"),
    alpha: parseApstar(readSource(S.FORMS.alpha.file), "ALPHA PARTICLE"),
    air: parsePdgAir(readSource(S.FORMS.air.file)),
    water_electron: parseEstar(
      readSource(S.FORMS.water_electron.file),
      "WATER, LIQUID",
    ),
    water_alpha: parseApstar(
      readSource(S.FORMS.water_alpha.file),
      "ALPHA PARTICLE",
      "WATER, LIQUID",
    ),
    argon_electron: parseEstar(
      readSource(S.FORMS.argon_electron.file),
      "ARGON",
    ),
    argon_alpha: parseApstar(
      readSource(S.FORMS.argon_alpha.file),
      "ALPHA PARTICLE",
      "ARGON",
    ),
  };
  return serializeStopping(assembleStopping(parsed, readManifest()));
}

/** Every generated file of the JSON document, by path. @param {any} doc */
export const stoppingOutputs = (doc) =>
  /** @type {[string, string][]} */ ([
    [S.STOPPING_INC_PATH, emitStoppingInc(doc)],
    [S.STOPPING_PAGE_PATH, emitStoppingPage(doc)],
  ]);

/**
 * @param {{ rel: (p: string) => string, firstDiff: (a: string, b: string) => string,
 *   log?: (s: string) => void }} io
 * @returns {string[]} problems
 */
export function checkStopping({ rel, firstDiff, log = console.log }) {
  if (!existsSync(S.STOPPING_JSON_PATH))
    return [`${rel(S.STOPPING_JSON_PATH)} missing`];
  const text = readFileSync(S.STOPPING_JSON_PATH, "utf8");
  const doc = JSON.parse(text);
  const errs = validateStopping(doc);
  for (const [path, want] of stoppingOutputs(doc)) {
    const got = existsSync(path) ? readFileSync(path, "utf8") : null;
    if (got === null) errs.push(`${rel(path)} missing`);
    else if (got !== want)
      errs.push(`${rel(path)} differs from the JSON (${firstDiff(got, want)})`);
  }
  if (S.stoppingCached()) {
    const fresh = stoppingJsonFromSources();
    if (fresh !== text)
      errs.push(
        `${rel(S.STOPPING_JSON_PATH)} differs from a rebuild from the cached pages (${firstDiff(text, fresh)})`,
      );
  } else {
    log(
      "check: ESTAR/PSTAR/ASTAR pages not cached; Stopping_Table not rebuilt from the sources (build.js fetches them)",
    );
  }
  return errs;
}
