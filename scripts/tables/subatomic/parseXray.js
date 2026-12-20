/* X-Ray Data Booklet Table 1-2 transcription parser (task 7.1). */
const HEADER = "z,symbol,k_alpha1_ev,k_beta1_ev";

/** Parse the selected Kα1 and Kβ1 rows, preserving the booklet precision. */
export function parseXrayCsv(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  if (lines.shift() !== HEADER)
    throw new Error(`Xray_Table: expected header ${HEADER}`);
  const seen = new Set();
  return lines.map((line, index) => {
    const cells = line.split(",");
    if (cells.length !== 4)
      throw new Error(`Xray_Table row ${index + 2}: expected 4 columns`);
    const [zText, symbol, kAlpha1Ev, kBeta1Ev] = cells;
    const z = Number(zText);
    if (!Number.isInteger(z) || z < 3 || !/^[A-Z][a-z]?$/.test(symbol))
      throw new Error(
        `Xray_Table row ${index + 2}: invalid element ${zText}:${symbol}`,
      );
    if (!(Number(kAlpha1Ev) > 0) || !(Number(kBeta1Ev) > Number(kAlpha1Ev)))
      throw new Error(`Xray_Table ${symbol}: invalid K energies`);
    if (seen.has(z) || seen.has(symbol))
      throw new Error(`Xray_Table ${symbol}: duplicate element`);
    seen.add(z);
    seen.add(symbol);
    return { z, symbol, k_alpha1_ev: kAlpha1Ev, k_beta1_ev: kBeta1Ev };
  });
}
