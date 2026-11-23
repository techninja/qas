/**
 * RFC 4180 record splitter for Matrix_Row CSV files (split from rows.js).
 * @module scripts/sweep/csv
 */

/**
 * Split RFC 4180 text into records of fields. Quoted fields may contain
 * `,`, `""`, and line breaks; records end with `\n` or `\r\n`.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsvRecords(text) {
  /** @type {string[][]} */
  const records = [];
  /** @type {string[]} */
  let rec = [];
  let cur = '';
  let inQ = false;
  let quoted = false;
  const endField = () => {
    rec.push(cur);
    cur = '';
    quoted = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c !== '"') cur += c;
      else if (text[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQ = false;
    } else if (c === ',') endField();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endField();
      records.push(rec);
      rec = [];
    } else if (c === '"' && cur === '' && !quoted) inQ = quoted = true;
    else if (c === '"') throw new Error(`csv record ${records.length + 1}: stray quote`);
    else if (quoted) throw new Error(`csv record ${records.length + 1}: text after closing quote`);
    else cur += c;
  }
  if (inQ) throw new Error(`csv record ${records.length + 1}: unterminated quoted field`);
  if (cur !== '' || quoted || rec.length) {
    endField();
    records.push(rec);
  }
  return records;
}
