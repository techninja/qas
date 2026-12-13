/**
 * Checks of a Stopping_Table document (subatomic-expansion task 3.27, Req
 * 7.4, 7.5, 34.2; split from `stoppingAssemble.js`): every source cited
 * with its URL, date and SHA-256; every row of printed numbers, positive
 * where it must be, rising in energy and CSDA range; the dry-air density
 * and radiation length; and the Range_Scale default equal to its rule. Runs
 * on the committed JSON too, with no cache. Pure.
 * @module scripts/tables/subatomic/stoppingValidate
 */
import { COL, KINDS, rangeScaleDefault } from './stoppingAssemble.js';

/** A printed table number (`1.975E+01`, `0.3304`). @param {string} x */
const num = (x) => /^\d\.\d{3,4}(E[+-]\d{2})?$/.test(x) && Number(x) >= 0;

/** Problems of one kind's rows. @param {string} kind @param {string[][]} rows @param {any} doc */
function rowProblems(kind, rows, doc) {
  const spec = KINDS[/** @type {keyof typeof KINDS} */ (kind)];
  const errs = [];
  if (rows.length !== doc.counts?.[kind] || rows.length < 40)
    errs.push(`${kind}: ${rows.length} rows`);
  rows.forEach((r, k) => {
    if (r.length !== spec.columns.length || !r.every(num))
      errs.push(`${kind} row ${k}: ${r.join(' ')}`);
    for (const c of [COL.T, COL.RANGE, COL.S_TOTAL])
      if (!(Number(r[c]) > 0)) errs.push(`${kind} row ${k}: column ${spec.columns[c]} not > 0`);
    const prev = rows[k - 1];
    const rises = !prev || (Number(r[COL.T]) > Number(prev[COL.T]) && Number(r[COL.RANGE]) > Number(prev[COL.RANGE])); // prettier-ignore
    if (!rises) errs.push(`${kind} row ${k}: energy or range does not rise`);
  });
  return errs;
}

/** Problems of a document, each naming the table and row. @param {any} doc @returns {string[]} */
export function validateStopping(doc) {
  const errs = [];
  for (const [key, s] of Object.entries(doc.sources ?? {}))
    if (!s.citation || !s.url || !s.retrieved || !/^[0-9a-f]{64}$/.test(s.sha256 ?? ''))
      errs.push(`source ${key}: citation, URL, date or SHA-256 missing`);
  if (Object.keys(doc.sources ?? {}).join() !== 'estar,pstar,astar,pdg_air')
    errs.push('sources: want estar, pstar, astar, pdg_air');
  for (const kind of Object.keys(KINDS)) errs.push(...rowProblems(kind, doc[kind] ?? [], doc));
  const m = doc.material ?? {};
  if (!(Number(m.density_g_cm3) > 0 && Number(m.x0_g_cm2) > 0))
    errs.push('material: density or X0 missing');
  try {
    const rs = rangeScaleDefault(doc.alpha ?? [], m.density_g_cm3);
    if (doc.range_scale?.default !== rs.text)
      errs.push(`range_scale: ${doc.range_scale?.default} ≠ the rule's ${rs.text}`);
  } catch (e) {
    errs.push(String(/** @type {Error} */ (e).message));
  }
  return errs;
}
