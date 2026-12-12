/**
 * Ionization_Table sources → `reference/ionization.subatomic.v1.json`
 * (subatomic-expansion task 3.17, Req 30.1, 30.2; design Component 17).
 *
 * - `ie`: one row per NIST ASD stage, in the CSV's order, `[z, q, ev, unc_ev,
 *   mark]` with the source's decimal strings, null for a blank row, and the
 *   mark `''`, `'[]'` (semi-empirical) or `'()'` (theoretical). A stage
 *   NIST does not list (an absent row, or a blank one) gets the kernel's
 *   Slater estimate, which is not stored here.
 * - `ea`: one row per element Z 1–118 from the Ning–Lu 2022 transcription,
 *   `[z, symbol, status, ev, unc_ev, limit, kind, ea_cm, method, refs, where]`:
 *   status `bound`, `unbound` or `unlisted`; ev and its uncertainty from the
 *   eV column; limit `<` for an upper limit (Ho, Er); kind `measured` or
 *   `calculated` (Calc. or SE only, no experimental method), `none` without
 *   a value.
 * @module scripts/tables/subatomic/ionAssemble
 */
import { paperValue, parseEaCsv, parseNist } from './parseIon.js';
import { ION_SOURCES, NIST_FILE, sha256 } from './sourcesIon.js';

/** The paper's experimental methods (Table 3, footnote b). */
const EXPERIMENTAL = new Set(['LPT', 'LPM', 'SEVI', 'VMI', 'AMS', 'DEA', 'e− scatt.']);
/** Number of stages of Z 1–118: Σ Z. */
export const STAGES = (118 * 119) / 2;

/** `measured` when the method names an experiment, else `calculated`. @param {string} method */
const kindOf = (method) =>
  method.split(/[/;,]/).some((m) => EXPERIMENTAL.has(m.trim())) ? 'measured' : 'calculated';

/**
 * One transcription row as its JSON row.
 * @param {Record<string, string>} r
 */
function eaRow(r) {
  const v = r.status === 'bound' ? paperValue(r.ea_ev) : null;
  const kind = v ? kindOf(r.method) : 'none';
  return [
    Number(r.z),
    r.symbol,
    r.status,
    v?.value ?? null,
    v?.unc ?? null,
    v?.limit ?? '',
    kind,
    r.ea_cm || null,
    r.method || null,
    r.refs || null,
    r.where || null,
  ];
}

/**
 * @param {{ nistText: string, nistMeta: { url: string, retrieved: string, sha256: string },
 *   eaText: string }} src
 */
export function assembleIon({ nistText, nistMeta, eaText }) {
  const nist = parseNist(nistText);
  const ie = nist.map((r) => [r.z, r.q, r.ev, r.unc, r.mark]);
  const ea = parseEaCsv(eaText).map(eaRow);
  const valued = nist.filter((r) => r.ev !== null);
  const count = (/** @type {(r: any[]) => boolean} */ f) => ea.filter(f).length;
  return {
    title: 'QAS Ionization_Table v1 (subatomic-expansion Requirement 30)',
    notes: [
      'ie: every stage NIST ASD lists, [z, q, ev, unc_ev, mark]; q is the charge of the ion that loses the electron.',
      'A stage absent here or with ev null has no NIST value: the kernel books the Slater estimate, an Illustrative_Marker quantity.',
      'ea: [z, symbol, status, ev, unc_ev, limit, kind, ea_cm, method, refs, where] from Ning and Lu 2022, values in eV.',
    ],
    sources: {
      nist_asd: {
        ...ION_SOURCES.nist_asd,
        file: NIST_FILE,
        retrieved: nistMeta.retrieved,
        sha256: nistMeta.sha256,
      },
      ning_lu_2022: { ...ION_SOURCES.ning_lu_2022, sha256: sha256(eaText) },
      slater_1930: ION_SOURCES.slater_1930,
      codata2018: ION_SOURCES.codata2018,
    },
    counts: {
      stages: STAGES,
      nist_rows: nist.length,
      nist_values: valued.length,
      nist_blank: nist.length - valued.length,
      estimated: STAGES - valued.length,
      semi_empirical: valued.filter((r) => r.mark === '[]').length,
      theoretical: valued.filter((r) => r.mark === '()').length,
      no_uncertainty: valued.filter((r) => r.unc === null).length,
      ea_bound: count((r) => r[2] === 'bound'),
      ea_unbound: count((r) => r[2] === 'unbound'),
      ea_unlisted: count((r) => r[2] === 'unlisted'),
    },
    ie_columns: ['z', 'q', 'ev', 'unc_ev', 'mark'],
    ie,
    ea_columns: [
      'z',
      'symbol',
      'status',
      'ev',
      'unc_ev',
      'limit',
      'kind',
      'ea_cm',
      'method',
      'refs',
      'where',
    ],
    ea,
  };
}

/**
 * The JSON text: the header pretty-printed, then one row per line.
 * @param {ReturnType<typeof assembleIon>} doc
 */
export function serializeIon(doc) {
  const { ie, ea, ...header } = doc;
  const head = JSON.stringify({ ...header, ie: '@IE@', ea: '@EA@' }, null, 2);
  const rows = (/** @type {any[][]} */ list) =>
    `[\n${list.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]`;
  return `${head.replace('"@IE@"', rows(ie)).replace('"@EA@"', rows(ea))}\n`;
}
