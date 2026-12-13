/**
 * Checks of the Capture_Table JSON (subatomic-expansion task 3.22, Req 31.3,
 * 7.5; design Component 18). Each problem names its entry (`127I`,
 * `element B`). Pure.
 *
 * - Sources: every source cited; the NCNR page with its URL, DOI, retrieval
 *   date and SHA-256.
 * - Nuclides: a known element and Z, a NUBASE2020 ground state (Z, A − Z),
 *   in strictly ascending (Z, A) order; the value, uncertainty and limit are
 *   exactly what `parseAbs` reads from the row's own page text, so an
 *   uncertainty is present wherever the source states one (Req 7.5); the
 *   channel is `ng` unless the nuclide is in `MARKED`, and every marked
 *   nuclide has a row; the row kind is `isotope` or `element`.
 * - Natural elements: a known Z and symbol, a value read from the text.
 * - The counts agree with the rows.
 * @module scripts/tables/subatomic/captureValidate
 */
import { SYMBOLS } from '#sim/nuclideFormat.js';
import { C, countRows } from './captureAssemble.js';
import { CHANNEL_CODES, MARKED, channelOf } from './captureChannels.js';
import { parseAbs } from './parseCapture.js';

const SHA = /^[0-9a-f]{64}$/;

/** @param {any} doc @param {string[]} errs */
function checkSources(doc, errs) {
  const s = doc.sources ?? {};
  for (const k of ['ncnr_sears1992', 'endf_b8', 'nubase2020'])
    if (!s[k]?.citation) errs.push(`source ${k}: no citation`);
  const n = s.ncnr_sears1992 ?? {};
  if (
    !n.url ||
    !n.doi ||
    !/^\d{4}-\d{2}-\d{2}$/.test(n.retrieved ?? '') ||
    !SHA.test(n.sha256 ?? '')
  )
    errs.push('source ncnr_sears1992: URL, DOI, retrieval date or SHA-256 missing');
}

/**
 * The value, uncertainty and limit agree with the page text.
 * @param {string} id @param {any[]} got - [sigma, unc, limit] @param {string} text
 * @param {string[]} errs
 */
function checkText(id, got, text, errs) {
  let want;
  try {
    want = parseAbs(text);
  } catch (e) {
    errs.push(`${id}: ${/** @type {Error} */ (e).message}`);
    return;
  }
  const w = want ? [want.value, want.unc, want.limit] : [null, null, ''];
  const names = ['value', 'uncertainty', 'limit'];
  for (const [i, k] of names.entries())
    if (got[i] !== w[i])
      errs.push(`${id}: ${k} ${JSON.stringify(got[i])} ≠ ${JSON.stringify(w[i])} from "${text}"`);
}

/**
 * @param {any} doc
 * @param {Set<string>} groundStates - `${z}-${n}` of every Full_Tier ground state
 * @returns {string[]} problems
 */
export function validateCapture(doc, groundStates) {
  /** @type {string[]} */
  const errs = [];
  checkSources(doc, errs);
  let prev = -1;
  for (const r of doc.nuclides ?? []) {
    const [z, a, symbol] = r;
    const id = `${a}${symbol}`;
    if (!Number.isInteger(z) || z < 1 || SYMBOLS[z] !== symbol) errs.push(`${id}: Z ${z}`);
    if (!Number.isInteger(a) || !groundStates.has(`${z}-${a - z}`))
      errs.push(`${id}: not a NUBASE2020 ground state`);
    const key = z * 1000 + a;
    if (key <= prev) errs.push(`${id}: out of (Z, A) order or repeated`);
    prev = key;
    checkText(id, [r[C.sigma_b], r[C.unc_b], r[C.limit]], r[C.abs_text], errs);
    if (r[C.sigma_b] === null) errs.push(`${id}: no value`);
    if (!CHANNEL_CODES.includes(r[C.channel]) || r[C.channel] !== channelOf(z, a))
      errs.push(`${id}: channel ${r[C.channel]}, expected ${channelOf(z, a)}`);
    if (r[C.row] !== 'isotope' && r[C.row] !== 'element') errs.push(`${id}: row ${r[C.row]}`);
    if (!r[C.conc_text]) errs.push(`${id}: no column-2 text`);
  }
  const keys = new Set((doc.nuclides ?? []).map((/** @type {any[]} */ r) => `${r[0]}-${r[1]}`));
  for (const m of MARKED)
    if (!keys.has(`${m.z}-${m.a}`)) errs.push(`marked ${m.a}${SYMBOLS[m.z]}: no row`);
  for (const r of doc.elements ?? []) {
    const id = `element ${r[1]}`;
    if (SYMBOLS[r[0]] !== r[1]) errs.push(`${id}: Z ${r[0]}`);
    checkText(id, r.slice(2, 5), r[5], errs);
  }
  const want = countRows(doc.nuclides ?? [], doc.elements ?? []);
  for (const [k, v] of Object.entries(want))
    if (JSON.stringify(doc.counts?.[k]) !== JSON.stringify(v))
      errs.push(`counts.${k} ${JSON.stringify(doc.counts?.[k])} ≠ ${JSON.stringify(v)}`);
  return errs;
}
