/* Xray_Table pipeline: sources to JSON, JSON to Rust, and checks (task 7.1). */
import { existsSync, readFileSync } from "node:fs";
import { emitXrayInc } from "./emitXray.js";
import { parseXrayCsv } from "./parseXray.js";
import { readManifest } from "./sources.js";
import * as S from "./sourcesXray.js";
import { assembleXray, serializeXray } from "./xrayAssemble.js";
import { validateXray } from "./xrayValidate.js";

/** Rebuild the JSON text from the committed transcription and cached PDF metadata. */
export function xrayJsonFromSources() {
  const meta = readManifest()[S.XRAY_BOOKLET_FILE];
  if (!meta)
    throw new Error(`${S.XRAY_BOOKLET_FILE}: no manifest entry (run build.js)`);
  const csvText = readFileSync(S.XRAY_CSV_PATH, "utf8");
  return serializeXray(assembleXray(parseXrayCsv(csvText), meta, csvText));
}

export const xrayOutputs = (doc) => [[S.XRAY_INC_PATH, emitXrayInc(doc)]];

/** Check citations, the JSON projection, transcription, and cached source rebuild. */
export function checkXray({ rel, firstDiff, log = console.log }) {
  if (!existsSync(S.XRAY_JSON_PATH))
    return [`${rel(S.XRAY_JSON_PATH)} missing`];
  const text = readFileSync(S.XRAY_JSON_PATH, "utf8");
  const doc = JSON.parse(text);
  const errs = validateXray(doc);
  for (const [path, want] of xrayOutputs(doc)) {
    const got = existsSync(path) ? readFileSync(path, "utf8") : null;
    if (got === null) errs.push(`${rel(path)} missing`);
    else if (got !== want)
      errs.push(`${rel(path)} differs from the JSON (${firstDiff(got, want)})`);
  }
  const csvText = readFileSync(S.XRAY_CSV_PATH, "utf8");
  const fromCsv = assembleXray(
    parseXrayCsv(csvText),
    doc.sources.xray_data_booklet,
    csvText,
  );
  if (JSON.stringify(fromCsv.elements) !== JSON.stringify(doc.elements))
    errs.push(
      `${rel(S.XRAY_JSON_PATH)} entries differ from ${rel(S.XRAY_CSV_PATH)}`,
    );
  if (
    fromCsv.sources.transcription.sha256 !== doc.sources?.transcription?.sha256
  )
    errs.push(
      `${rel(S.XRAY_JSON_PATH)} transcription SHA-256 differs from the CSV`,
    );
  if (S.xrayCached()) {
    const fresh = xrayJsonFromSources();
    if (fresh !== text)
      errs.push(
        `${rel(S.XRAY_JSON_PATH)} differs from cached sources (${firstDiff(text, fresh)})`,
      );
  } else {
    log(
      "check: X-Ray Data Booklet PDF not cached; PDF metadata rebuild skipped",
    );
  }
  return errs;
}
