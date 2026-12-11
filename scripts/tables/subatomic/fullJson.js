/**
 * Full_Tier entries → `reference/nuclides.full.v1.json` text (task 11.1):
 * the header pretty-printed, then one entry per line as the positional
 * array the header's `columns` describe, so a diff shows one nuclide per
 * changed line and the file stays within its 700 KB budget (Req 26.5).
 * @module scripts/tables/subatomic/fullJson
 */

/** NUBASE2020 intensity text with its operator: `93.1`, `~100`, `<1.5`, `?`, `8.3#`. */
export function branchText(/** @type {any} */ m) {
  if (m.op === '?') return '?';
  return `${m.op === '=' ? '' : m.op}${m.text}${m.estimated ? '#' : ''}`;
}

/** The flag letters of an entry (header `columns.flags`). @param {any} e */
export function flagLetters(e) {
  const hl = e.hl;
  return [
    hl.stable && 'S',
    e.unbound && 'U',
    e.massEst && 'm',
    hl.estimated && 'e',
    hl.limit && 'l',
    hl.none && 'n',
  ]
    .filter(Boolean)
    .join('');
}

/** Exact decimal shift: `x` × 10^k through its shortest decimal text. */
export function shift(/** @type {number} */ x, /** @type {number} */ k) {
  const [m, e = '0'] = String(x).split('e');
  return Number(`${m}e${Number(e) + k}`);
}

/** One entry as its JSON row. @param {any} e */
export function fullRow(e) {
  const hl = e.hl;
  const modes = e.modes.map((m) => [
    m.key,
    branchText(m),
    m.unc,
    m.dz,
    m.dn,
    m.q?.q ?? null,
    m.q?.unc ?? null,
    m.q ? `${m.q.src}${m.q.est ? '#' : ''}` : '',
  ]);
  const ab = e.abundance ? [e.abundance.value, e.abundance.unc] : null;
  return [
    e.z,
    e.n,
    e.iso,
    e.name,
    flagLetters(e),
    e.mass,
    shift(e.massUnc, 6),
    [hl.text, hl.unit, hl.unc, hl.s],
    ab,
    modes,
    e.detailed,
  ];
}

/**
 * @param {{ entries: any[] } & Record<string, any>} full - `assembleFull` output
 * @returns {string}
 */
export function serializeFull(full) {
  const { entries, ...header } = full;
  const head = JSON.stringify({ ...header, nuclides: '@ROWS@' }, null, 2);
  const rows = entries.map((e) => JSON.stringify(fullRow(e))).join(',\n');
  return `${head.replace('"@ROWS@"', `[\n${rows}\n  ]`)}\n`;
}
