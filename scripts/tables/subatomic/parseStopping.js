/**
 * Readers of the cached Stopping_Table pages (subatomic-expansion task 3.27,
 * Req 34.2): the `<pre>` table of the NIST ESTAR, PSTAR and ASTAR text
 * output, and the radiation length of the PDG air page. Every value keeps
 * the text the page prints (`1.975E+01`), so the JSON, the kernel include
 * and the page module parse the same decimal to the same f64. Anything the
 * readers do not recognise throws, so a changed page cannot be read
 * silently. Pure.
 * @module scripts/tables/subatomic/parseStopping
 */

/** A printed number: `1.975E+01`, or a detour factor such as `0.3304`. */
const NUM = /^(?:\d\.\d{3}E[+-]\d{2}|\d\.\d{4})$/;
/**
 * The non-blank `<pre>` lines of a page, with `<br>` as line breaks and the
 * tags removed. @param {string} html
 */
export function preLines(html) {
  const m = html.match(/<pre>([\s\S]*?)<\/pre>/i);
  if (!m) throw new Error("no <pre> table in the page");
  return m[1]
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
}
/** The data rows (lines of `width` printed numbers), as text. @param {string[]} lines @param {number} width */
export function numberRows(lines, width) {
  const rows = [];
  for (const l of lines) {
    const cells = l.split(/\s+/);
    if (!cells.every((c) => NUM.test(c))) continue;
    if (cells.length !== width)
      throw new Error(`row of ${cells.length} values, want ${width}: ${l}`);
    rows.push(cells);
  }
  return rows;
}
/** Check the rows rise in energy and in CSDA range (column `range`). @param {string[][]} rows @param {number} range */
function checkMonotone(rows, range, what) {
  for (let k = 1; k < rows.length; k++)
    for (const c of [0, range])
      if (!(Number(rows[k][c]) > Number(rows[k - 1][c])))
        throw new Error(
          `${what}: column ${c} does not rise at row ${k} (${rows[k][0]} MeV)`,
        );
}
/**
 * ESTAR (electrons): `[T, collision, radiative, total, csda, yield,
 * density_effect]` per row, MeV, MeV cm²/g and g/cm², with the density and
 * the mean excitation energy of the header.
 * @param {string} html @param {string} [material]
 */
export function parseEstar(html, material = "AIR, DRY (NEAR SEA LEVEL)") {
  const lines = preLines(html);
  if (!lines.some((l) => l.includes(`Electrons in  ${material}`)))
    throw new Error(`ESTAR: not the ${material} table`);
  const k = lines.findIndex((l) => /Density, g\/cm3\s+I, eV/.test(l));
  const head = lines[k + 1]?.split(/\s+/) ?? [];
  if (k < 0 || head.length !== 2)
    throw new Error("ESTAR: no density and I line");
  const rows = numberRows(lines, 7);
  checkMonotone(rows, 4, "ESTAR");
  return { density: head[0], mean_excitation_ev: head[1], rows };
}
/**
 * PSTAR or ASTAR (protons, helium ions): `[T, S_e, S_n, S_total, csda,
 * projected, detour]` per row. `title` the program's first line.
 * @param {string} html @param {'PROTON' | 'ALPHA PARTICLE'} title @param {string} [material]
 */
export function parseApstar(
  html,
  title,
  material = "AIR (dry, near sea level)",
) {
  const lines = preLines(html);
  if (lines[0] !== `${title} STOPPING POWER AND RANGE`)
    throw new Error(`${title}: unexpected title "${lines[0]}"`);
  if (lines[1] !== material)
    throw new Error(`${title}: not the ${material} table`);
  const want = [
    "T",
    "STOP(e)",
    "STOP(n)",
    "STOP(t)",
    "RANGE(c)",
    "RANGE(p)",
    "DETOUR",
  ].join(" ");
  if (!lines.some((l) => l.split(/\s+/).join(" ") === want))
    throw new Error(`${title}: columns changed`);
  const rows = numberRows(lines, 7);
  checkMonotone(rows, 4, title);
  return { rows };
}
/**
 * The radiation length of the PDG air page: its text in g/cm² (`36.62`)
 * and the density the page states (20 °C, 1 atm).
 * @param {string} html
 */
export function parsePdgAir(html) {
  if (!/Atomic and nuclear properties of air \(dry, 1 atm\)/.test(html))
    throw new Error("PDG: not the dry-air page");
  const x0 = html.match(
    /Radiation length<\/td>\s*<td>(?:<[^>]*>)*\s*([0-9.]+)\s*<td>g cm<sup>-2<\/sup>/,
  );
  const rho = html.match(
    /Density[\s\S]*?<font[^>]*>\s*([0-9.]+E-0[0-9])<\/td>/,
  );
  if (!x0 || !rho) throw new Error("PDG: no radiation length or density");
  return { x0_g_cm2: x0[1], density: rho[1] };
}
