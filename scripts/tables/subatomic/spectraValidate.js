/*
 * Spectral_Table checks (subatomic-expansion task 5.1, Req 7.2, 7.4, 7.5).
 * Every problem names its source, element or line. Pure.
 * @module scripts/tables/subatomic/spectraValidate
 */
import { HYDROGEN_RYDBERG_M_INV, SPECTRAL_ELEMENTS } from './sourcesSpectra.js';

const sourceComplete = (source) => Boolean(source?.citation && (source?.doi || source?.url));

/** @param {any} doc @returns {string[]} */
export function validateSpectra(doc) {
  const errs = [];
  for (const key of ['rydberg', 'nist_asd'])
    if (!sourceComplete(doc.sources?.[key]))
      errs.push(`source ${key}: citation and DOI or URL missing`);
  const expected = SPECTRAL_ELEMENTS.map(([z, symbol]) => `${z}:${symbol}`);
  const got = (doc.elements ?? []).map((e) => `${e.z}:${e.symbol}`);
  if (got.join() !== expected.join()) errs.push(`elements: ${got.join()} != ${expected.join()}`);
  const h = doc.elements?.[0];
  if (!h?.rydberg || h?.source !== 'rydberg' || h?.lines?.length)
    errs.push('H: must be a line-free Rydberg entry');
  if (doc.sources?.rydberg?.constant_m_inv !== HYDROGEN_RYDBERG_M_INV)
    errs.push(`H: Rydberg constant ${doc.sources?.rydberg?.constant_m_inv}`);
  const ids = new Set();
  let nLines = 0;
  for (const element of doc.elements ?? []) {
    if (!sourceComplete(doc.sources?.[element.source]))
      errs.push(`${element.symbol}: source ${element.source} missing`);
    if (!Array.isArray(element.used_by) || !element.used_by.length)
      errs.push(`${element.symbol}: used_by missing`);
    if (element.symbol !== 'H' && (element.rydberg || !(element.lines?.length > 0)))
      errs.push(`${element.symbol}: tabulated neutral lines missing`);
    let previous = -Infinity;
    let max = 0;
    for (const line of element.lines ?? []) {
      nLines += 1;
      const id = `${element.symbol}:${line.id}`;
      if (ids.has(id)) errs.push(`${id}: duplicate id`);
      ids.add(id);
      const wavelength = Number(line.wavelength_nm);
      const intensity = Number(line.intensity);
      const relative = Number(line.rel_intensity);
      if (!(wavelength > 0) || wavelength < previous)
        errs.push(`${id}: wavelength invalid or unsorted`);
      if (!(intensity > 0) || !(relative > 0 && relative <= 1))
        errs.push(`${id}: intensity invalid`);
      if (!['air', 'vacuum'].includes(line.medium)) errs.push(`${id}: medium ${line.medium}`);
      if (!line.line_ref || line.source !== 'nist_asd')
        errs.push(`${id}: NIST source or line_ref missing`);
      if (line.wavelength_uncertainty_nm !== null)
        errs.push(`${id}: Handbook uncertainty must be explicit null`);
      previous = wavelength;
      max = Math.max(max, relative);
    }
    if (element.symbol !== 'H' && max !== 1)
      errs.push(`${element.symbol}: strongest line is ${max}, not 1`);
  }
  const files = doc.sources?.nist_asd?.files ?? [];
  if (files.length !== SPECTRAL_ELEMENTS.length - 1)
    errs.push(`source nist_asd: ${files.length} files`);
  for (const f of files)
    if (!f.symbol || !f.url || !f.retrieved || !/^[0-9a-f]{64}$/.test(f.sha256 ?? ''))
      errs.push(`source nist_asd ${f.symbol ?? '?'}: URL, date or SHA-256 missing`);
  if (!doc.sources?.nist_asd?.wavelength_uncertainty)
    errs.push('source nist_asd: wavelength uncertainty note missing');
  if (
    doc.counts?.elements !== expected.length ||
    doc.counts?.tabulated_elements !== expected.length - 1 ||
    doc.counts?.lines !== nLines
  )
    // prettier-ignore
    errs.push(`counts: ${JSON.stringify(doc.counts)} != ${expected.length}/20/${nLines}`);
  const na = doc.elements?.find((e) => e.symbol === 'Na');
  const sodium = (na?.lines ?? []).map((l) => l.wavelength_nm);
  if (!sodium.includes('588.9950') || !sodium.includes('589.5924'))
    errs.push(`Na: D doublet missing (${sodium.join(', ')})`);
  return errs;
}
