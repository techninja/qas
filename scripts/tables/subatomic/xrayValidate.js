/* Xray_Table checks (task 7.1, Requirements 7.3, 7.4, 7.5). */
import { XRAY_ELEMENTS } from "./sourcesXray.js";

const completeSource = (source) =>
  Boolean(source?.citation && (source?.doi || source?.url));

/** Every error names its source, element, or line. */
export function validateXray(doc) {
  const errs = [];
  for (const key of ["xray_data_booklet", "moseley"])
    if (!completeSource(doc.sources?.[key]))
      errs.push(`source ${key}: citation and DOI or URL missing`);
  const booklet = doc.sources?.xray_data_booklet;
  if (
    !booklet?.table_url ||
    !booklet?.retrieved ||
    !/^[0-9a-f]{64}$/.test(booklet?.sha256 ?? "")
  )
    errs.push(
      "source xray_data_booklet: table URL, retrieval date or SHA-256 missing",
    );
  if (!booklet?.energy_uncertainty)
    errs.push("source xray_data_booklet: energy uncertainty note missing");
  if (!/^[0-9a-f]{64}$/.test(doc.sources?.transcription?.sha256 ?? ""))
    errs.push("source transcription: SHA-256 missing");
  const expected = XRAY_ELEMENTS.map(([z, symbol]) => `${z}:${symbol}`);
  const got = (doc.elements ?? []).map(
    (element) => `${element.z}:${element.symbol}`,
  );
  if (got.join() !== expected.join())
    errs.push(`elements: ${got.join()} != ${expected.join()}`);
  const tolerance = Number(doc.selection?.moseley_tolerance_relative);
  const coefficient = Number(doc.sources?.moseley?.coefficient_ev);
  if (!(tolerance > 0) || !(coefficient > 0))
    errs.push("Moseley coefficient or tolerance invalid");
  let previous = -Infinity;
  const ids = new Set();
  let nLines = 0;
  for (const element of doc.elements ?? []) {
    if (!Array.isArray(element.used_by) || !element.used_by.length)
      errs.push(`${element.symbol}: used_by missing`);
    const lines = element.lines ?? [];
    if (lines.length !== 2)
      errs.push(`${element.symbol}: expected Kalpha1 and Kbeta1`);
    const alpha = lines.find((line) => line.family === "Kalpha");
    const beta = lines.find((line) => line.family === "Kbeta");
    for (const entry of lines) {
      nLines += 1;
      const id = `${element.symbol}:${entry.id}`;
      if (ids.has(id)) errs.push(`${id}: duplicate id`);
      ids.add(id);
      if (!(Number(entry.energy_ev) > 0)) errs.push(`${id}: energy invalid`);
      if (
        entry.energy_uncertainty_ev !== null ||
        entry.flags?.join() !== "uncertainty_not_reported"
      )
        errs.push(`${id}: absent uncertainty must be null and flagged`);
      if (
        entry.source !== "xray_data_booklet" ||
        !completeSource(doc.sources?.[entry.source])
      )
        errs.push(`${id}: source missing`);
    }
    if (!alpha || alpha.id !== "Kalpha1" || alpha.transition !== "K-L3")
      errs.push(`${element.symbol}: Kalpha1 transition missing`);
    if (!beta || beta.id !== "Kbeta1" || beta.transition !== "K-M3")
      errs.push(`${element.symbol}: Kbeta1 transition missing`);
    const alphaEv = Number(alpha?.energy_ev);
    if (!(Number(beta?.energy_ev) > alphaEv))
      errs.push(`${element.symbol}: Kbeta1 must exceed Kalpha1`);
    if (!(alphaEv > previous))
      errs.push(`${element.symbol}: Kalpha1 is not monotonic`);
    const moseley = coefficient * (element.z - 1) ** 2;
    if (Math.abs(alphaEv / moseley - 1) > tolerance)
      errs.push(
        `${element.symbol}: Kalpha1 ${alphaEv} eV outside Moseley tolerance`,
      );
    previous = alphaEv;
  }
  if (doc.counts?.elements !== expected.length || doc.counts?.lines !== nLines)
    errs.push(
      `counts: ${JSON.stringify(doc.counts)} != ${expected.length}/${nLines}`,
    );
  return errs;
}
