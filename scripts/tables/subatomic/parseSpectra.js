/*
 * Reader for NIST Handbook neutral-atom strong-line pages
 * (subatomic-expansion task 5.1, Req 7.2). Values remain source text.
 * @module scripts/tables/subatomic/parseSpectra
 */

/** Shift an Angstrom decimal left once without losing source precision. */
export function angstromToNm(value) {
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error(`wavelength ${value}`);
  const [whole, fraction = ''] = value.split('.');
  const digits = `${whole}${fraction}`.padStart(fraction.length + 2, '0');
  const cut = digits.length - fraction.length - 1;
  return `${digits.slice(0, cut)}.${digits.slice(cut)}`;
}

/** Text content sufficient for the fixed-width table, preserving newlines. */
function textContent(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&Aring;/g, 'A')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '');
}

/**
 * Parse the numeric-intensity rows for one neutral spectrum (`Na I`, etc.).
 * Rows without a stated intensity cannot supply `rel_intensity` and are skipped.
 * @param {string} html @param {string} symbol
 */
export function parseStrongLines(html, symbol) {
  let medium = '';
  const rows = [];
  const spectrum = new RegExp(
    `^(.*)\\s+(\\d+(?:\\.\\d+)?)\\s+${symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+I\\s+([A-Za-z0-9]+)\\s*$`,
  );
  for (const raw of textContent(html).split('\n')) {
    const line = raw.trim();
    if (line === 'Vacuum' || line === 'Air') {
      medium = line.toLowerCase();
      continue;
    }
    const m = raw.match(spectrum);
    if (!m) continue;
    const intensity = m[1].trim().match(/^(\d+)/)?.[1];
    if (!intensity) continue;
    if (!medium) throw new Error(`${symbol} ${m[2]} A: wavelength medium missing`);
    rows.push({
      wavelength_angstrom: m[2],
      wavelength_nm: angstromToNm(m[2]),
      intensity,
      medium,
      line_ref: m[3],
    });
  }
  if (!rows.length) throw new Error(`${symbol}: no numeric neutral strong lines`);
  return rows;
}
