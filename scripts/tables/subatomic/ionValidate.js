/**
 * Checks of the Ionization_Table JSON (subatomic-expansion task 3.17, Req
 * 30.1, 30.2, 7.5; design Component 17). Each problem names its entry
 * (`IE 104+14`, `EA 7 N`). Pure.
 *
 * - Sources: every source cited, the NIST file with its URL, date and SHA-256.
 * - Stages: Z 1–118, 0 ≤ q < Z, in (Z, q) order, each once; a value is a
 *   positive decimal with a mark of '', '[]' or '()'; an uncertainty wherever
 *   NIST gives one (it gives none for exactly `NIST_NO_UNC` values); the
 *   counts agree; every stage without a value has a finite, positive Slater
 *   estimate.
 * - Electron affinities (the EA sanity rules): one row per Z 1–118 with the
 *   kernel's symbol; a bound EA is positive and below the first ionization
 *   energy, has an uncertainty unless it is a limit, a calculation or Ra's AMS
 *   estimate, and its cm⁻¹ and eV columns agree to their printed rounding;
 *   an unbound or unlisted element has no value; the noble gases He–Rn and N
 *   are unbound.
 * @module scripts/tables/subatomic/ionValidate
 */
import { SYMBOLS } from '#sim/nuclideFormat.js';
import { slaterIe } from '#sim/ionizationEstimate.js';
import { paperValue } from './parseIon.js';
import { STAGES } from './ionAssemble.js';

/** NIST ASD ver. 5.12 values listed without an uncertainty ("(b) … unknown"). */
export const NIST_NO_UNC = 14;
/** 1 eV/hc in cm⁻¹ (CODATA 2018), the paper's conversion factor. */
export const CM_PER_EV = 8065.543937;
const DEC = /^\d+(\.\d+)?$/;
const NOT_BOUND = [2, 7, 10, 18, 36, 54, 86];
/** A measured EA the paper gives without an uncertainty: Ra (AMS estimate). */
const MEASURED_NO_UNC = new Set([88]);
const decimals = (/** @type {string} */ s) => (s.split('.')[1] ?? '').length;

/** @param {any} doc @param {string[]} errs */
function checkSources(doc, errs) {
  const s = doc.sources ?? {};
  for (const k of ['nist_asd', 'ning_lu_2022', 'slater_1930', 'codata2018'])
    if (!s[k]?.citation) errs.push(`source ${k}: no citation`);
  const n = s.nist_asd ?? {};
  if (
    !n.url ||
    !/^\d{4}-\d{2}-\d{2}$/.test(n.retrieved ?? '') ||
    !/^[0-9a-f]{64}$/.test(n.sha256 ?? '')
  )
    errs.push('source nist_asd: URL, retrieval date or SHA-256 missing');
  if (!s.ning_lu_2022?.doi || !/^[0-9a-f]{64}$/.test(s.ning_lu_2022?.sha256 ?? ''))
    errs.push('source ning_lu_2022: DOI or SHA-256 missing');
}

/** @param {any} doc @param {string[]} errs @returns {Map<string, any[]>} */
function checkStages(doc, errs) {
  const byKey = new Map();
  let prev = -1;
  for (const r of doc.ie ?? []) {
    const [z, q, ev, unc, mark] = r;
    const id = `IE ${z}+${q}`;
    const k = (z * (z - 1)) / 2 + q;
    if (!(Number.isInteger(z) && z >= 1 && z <= 118 && Number.isInteger(q) && q >= 0 && q < z))
      errs.push(`${id}: no such stage`);
    if (k <= prev) errs.push(`${id}: out of (Z, q) order or repeated`);
    prev = k;
    if (!['', '[]', '()'].includes(mark) || (ev === null && mark)) errs.push(`${id}: mark ${mark}`);
    if (ev !== null && (!DEC.test(ev) || !(Number(ev) > 0))) errs.push(`${id}: value ${ev}`);
    if (unc !== null && (ev === null || !DEC.test(unc))) errs.push(`${id}: uncertainty ${unc}`);
    byKey.set(`${z}-${q}`, r);
  }
  const valued = [...byKey.values()].filter((r) => r[2] !== null);
  const noUnc = valued.filter((r) => r[3] === null);
  if (noUnc.length !== NIST_NO_UNC)
    errs.push(
      `IE: ${noUnc.length} values without an uncertainty (NIST gives none for ${NIST_NO_UNC}): ${noUnc.map((r) => `${r[0]}+${r[1]}`).join(' ')}`,
    );
  const c = doc.counts ?? {};
  const want = {
    stages: STAGES,
    nist_rows: byKey.size,
    nist_values: valued.length,
    estimated: STAGES - valued.length,
  };
  for (const [key, v] of Object.entries(want))
    if (c[key] !== v) errs.push(`counts.${key} ${c[key]} ≠ ${v}`);
  for (let z = 1; z <= 118; z++)
    for (let q = 0; q < z; q++) {
      if (byKey.get(`${z}-${q}`)?.[2]) continue;
      const e = slaterIe(z, q);
      if (!(Number.isFinite(e) && e > 0)) errs.push(`IE ${z}+${q}: Slater estimate ${e}`);
    }
  return byKey;
}

/** @param {any} doc @param {Map<string, any[]>} ie @param {string[]} errs */
function checkEa(doc, ie, errs) {
  const rows = doc.ea ?? [];
  if (rows.length !== 118) errs.push(`EA: ${rows.length} rows, not 118`);
  rows.forEach((r, i) => {
    const [z, sym, status, ev, unc, limit, kind, cm] = r;
    const id = `EA ${z} ${sym}`;
    if (z !== i + 1 || sym !== SYMBOLS[z])
      errs.push(`${id}: expected Z ${i + 1} ${SYMBOLS[i + 1]}`);
    if (status !== 'bound') {
      if (!['unbound', 'unlisted'].includes(status)) errs.push(`${id}: status ${status}`);
      if (ev !== null || unc !== null || kind !== 'none')
        errs.push(`${id}: ${status} with a value`);
      return;
    }
    if (!DEC.test(ev ?? '') || !(Number(ev) > 0)) errs.push(`${id}: bound EA ${ev} not positive`);
    const ie0 = ie.get(`${z}-0`)?.[2];
    if (ie0 && !(Number(ev) < Number(ie0))) errs.push(`${id}: EA ${ev} ≥ first ionization ${ie0}`);
    if (unc === null && !limit && kind !== 'calculated' && !MEASURED_NO_UNC.has(z))
      errs.push(`${id}: measured EA without an uncertainty`);
    const c = cm ? paperValue(cm) : null;
    if (c && !limit && !c.limit) {
      const tol = 0.5 * 10 ** -decimals(ev) + (0.5 * 10 ** -decimals(c.value)) / CM_PER_EV;
      const d = Math.abs(Number(c.value) / CM_PER_EV - Number(ev));
      if (d > tol)
        errs.push(`${id}: ${cm} cm⁻¹ is ${(Number(c.value) / CM_PER_EV).toFixed(9)} eV, not ${ev}`);
    }
  });
  for (const z of NOT_BOUND)
    if (rows[z - 1]?.[2] !== 'unbound') errs.push(`EA ${z}: expected unbound`);
}

/**
 * @param {any} doc - the Ionization_Table document
 * @returns {string[]} problems
 */
export function validateIon(doc) {
  const errs = [];
  checkSources(doc, errs);
  const ie = checkStages(doc, errs);
  checkEa(doc, ie, errs);
  const c = doc.counts ?? {};
  const n = (/** @type {string} */ s) => (doc.ea ?? []).filter((r) => r[2] === s).length;
  for (const s of ['bound', 'unbound', 'unlisted'])
    if (c[`ea_${s}`] !== n(s)) errs.push(`counts.ea_${s} ${c[`ea_${s}`]} ≠ ${n(s)}`);
  return errs;
}
