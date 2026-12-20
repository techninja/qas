/**
 * Stopping_Table checks (subatomic-expansion tasks 3.27 and 7.2; Req 7.4,
 * 12.5, 13.4, 34.2): citations and source hashes, all printed NIST rows,
 * the dry-air and illustrative material metadata, and the Range_Scale rule.
 * @module scripts/tables/subatomic/stoppingValidate
 */
import { COL, TABLES, rangeScaleDefault } from "./stoppingAssemble.js";

const num = (x) => /^\d\.\d{3,4}(E[+-]\d{2})?$/.test(x) && Number(x) >= 0;

/** @param {string} kind @param {string[][]} rows @param {any} doc */
function rowProblems(kind, rows, doc) {
  const spec = TABLES[kind];
  const errs = [];
  if (rows.length !== doc.counts?.[kind] || rows.length < 40)
    errs.push(`${kind}: ${rows.length} rows`);
  rows.forEach((r, k) => {
    if (r.length !== spec.columns.length || !r.every(num))
      errs.push(`${kind} row ${k}: ${r.join(" ")}`);
    for (const c of [COL.T, COL.RANGE, COL.S_TOTAL])
      if (!(Number(r[c]) > 0))
        errs.push(`${kind} row ${k}: column ${spec.columns[c]} not > 0`);
    const prev = rows[k - 1];
    const rises = !prev || (Number(r[COL.T]) > Number(prev[COL.T]) && Number(r[COL.RANGE]) > Number(prev[COL.RANGE])); // prettier-ignore
    if (!rises) errs.push(`${kind} row ${k}: energy or range does not rise`);
  });
  return errs;
}

/** @param {any} doc @returns {string[]} */
export function validateStopping(doc) {
  const errs = [];
  for (const [key, s] of Object.entries(doc.sources ?? {}))
    if (
      !s.citation ||
      !s.doi ||
      !s.url ||
      !s.retrieved ||
      !/^[0-9a-f]{64}$/.test(s.sha256 ?? "")
    )
      errs.push(`source ${key}: citation, DOI, URL, date or SHA-256 missing`);
  const sourceKeys = ['estar', 'pstar', 'astar', 'pdg_air', 'estar_water', 'astar_water', 'estar_argon', 'astar_argon']; // prettier-ignore
  if (Object.keys(doc.sources ?? {}).join() !== sourceKeys.join())
    errs.push(`sources: want ${sourceKeys.join(", ")}`);
  for (const kind of Object.keys(TABLES))
    errs.push(...rowProblems(kind, doc[kind] ?? [], doc));
  const m = doc.material ?? {};
  if (!(Number(m.density_g_cm3) > 0 && Number(m.x0_g_cm2) > 0))
    errs.push("material: density or X0 missing");
  for (const key of ["water", "argon"]) {
    const x = doc.materials?.[key] ?? {};
    if (!(Number(x.density_g_cm3) > 0 && Number(x.mean_excitation_ev) > 0))
      errs.push(`material ${key}: density or mean excitation energy missing`);
  }
  if (!/illustrative/i.test(doc.illustrative ?? ""))
    errs.push("illustrative: model label missing");
  try {
    const rs = rangeScaleDefault(doc.alpha ?? [], m.density_g_cm3);
    if (doc.range_scale?.default !== rs.text)
      errs.push(
        `range_scale: ${doc.range_scale?.default} ≠ the rule's ${rs.text}`,
      );
  } catch (e) {
    errs.push(String(/** @type {Error} */ (e).message));
  }
  return errs;
}
