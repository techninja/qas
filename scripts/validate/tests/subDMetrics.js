/** Moseley Kα metrics over committed table rows and kernel-emitted lines. */
import { readFileSync } from "node:fs";

const TABLE_URL = new URL(
  "../../../reference/xray.subatomic.v1.json",
  import.meta.url,
);
export const XRAY_TABLE = Object.freeze(
  JSON.parse(readFileSync(TABLE_URL, "utf8")),
);
/** Text round-trip allowance between the CLI's keV PB row and the table's eV value. */
export const OUTPUT_TOLERANCE_EV = 1e-9;
const g = (x, n = 8) => (Number.isFinite(x) ? +x.toPrecision(n) : x);
const alphaOf = (element) =>
  element.lines.find((line) => line.family === "Kalpha");

/**
 * Compare actual Particle_Birth output with the Xray_Table and Moseley's trend.
 * A sample is `{z, emittedEv, photoelectricEvents}` from one real command run.
 */
export function moseleyMetric(samples, table = XRAY_TABLE) {
  const coefficient = Number(table.sources.moseley.coefficient_ev);
  const tolerance = Number(table.selection.moseley_tolerance_relative);
  const byZ = new Map(samples.map((sample) => [sample.z, sample]));
  const rows = table.elements.map((element) => {
    const sample = byZ.get(element.z);
    const emitted = Number(sample?.emittedEv);
    const tableEv = Number(alphaOf(element)?.energy_ev);
    const moseleyEv = coefficient * (element.z - 1) ** 2;
    return {
      z: element.z,
      symbol: element.symbol,
      emitted,
      tableEv,
      moseleyEv,
      events: sample?.photoelectricEvents ?? 0,
      tableError: Math.abs(emitted - tableEv),
      relativeError: Math.abs(emitted / moseleyEv - 1),
    };
  });
  const observed = rows.filter((row) => Number.isFinite(row.emitted));
  const monotonic = rows
    .slice(1)
    .filter((row, i) => row.emitted > rows[i].emitted).length;
  const maxTableError = Math.max(...rows.map((row) => row.tableError));
  const maxRelativeError = Math.max(...rows.map((row) => row.relativeError));
  const eventCases = rows.filter((row) => row.events > 0).length;
  const pass =
    observed.length === rows.length &&
    eventCases === rows.length &&
    monotonic === rows.length - 1 &&
    maxTableError <= OUTPUT_TOLERANCE_EV &&
    maxRelativeError <= tolerance;
  return {
    pass,
    metrics: {
      covered_elements: `${observed.length}/${rows.length}`,
      photoelectric_event_cases: `${eventCases}/${rows.length}`,
      monotonic_pairs: `${monotonic}/${Math.max(0, rows.length - 1)}`,
      max_table_error_ev: g(maxTableError, 4),
      max_moseley_relative_error: g(maxRelativeError, 6),
    },
    expected: {
      kernel_output: `${rows.length}/${rows.length} Kα births after photoelectric events; |Eout−Etable| ≤ ${OUTPUT_TOLERANCE_EV} eV`,
      moseley_trend: `strictly increasing; |E/[${coefficient} eV·(Z−1)²]−1| ≤ ${tolerance}`,
    },
    detail: rows
      .map(
        (row) =>
          `${row.symbol} Z=${row.z}: ${g(row.emitted)} eV, table ${g(row.tableEv)} eV, ` +
          `Moseley ${g(row.moseleyEv)} eV, relative error ${g(row.relativeError, 6)}, ` +
          `photoelectric events ${row.events}`,
      )
      .join("\n  "),
  };
}
