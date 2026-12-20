/* Assemble the small characteristic Xray_Table (task 7.1, Req 7.3, 7.7). */
import { createHash } from "node:crypto";
import {
  XRAY_BOOKLET_FILE,
  XRAY_ELEMENTS,
  XRAY_SOURCES,
} from "./sourcesXray.js";

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const line = (family, transition, energy) => ({
  id: family === "Kalpha" ? "Kalpha1" : "Kbeta1",
  family,
  transition,
  energy_ev: energy,
  energy_uncertainty_ev: null,
  flags: ["uncertainty_not_reported"],
  source: "xray_data_booklet",
});

/** Assemble cited JSON from the committed transcription and cached PDF metadata. */
export function assembleXray(rows, bookletMeta, csvText) {
  const byElement = new Map(rows.map((row) => [`${row.z}:${row.symbol}`, row]));
  const elements = XRAY_ELEMENTS.map(([z, symbol]) => {
    const row = byElement.get(`${z}:${symbol}`);
    if (!row)
      throw new Error(`Xray_Table: ${symbol} missing from transcription`);
    return {
      z,
      symbol,
      used_by: ["Xray_Engine", "Moseley_validation"],
      lines: [
        line("Kalpha", "K-L3", row.k_alpha1_ev),
        line("Kbeta", "K-M3", row.k_beta1_ev),
      ],
    };
  });
  return {
    title: "QAS Xray_Table v1 (subatomic-expansion Requirement 7.3)",
    description:
      "Selected K-alpha1 and K-beta1 characteristic energies from X-Ray Data Booklet Table 1-2. Coverage is the current kernel element set with both lines, plus copper for the X-ray-tube target. The source gives no uncertainties, so every line is explicitly flagged uncertainty_not_reported.",
    sources: {
      xray_data_booklet: {
        ...XRAY_SOURCES.xray_data_booklet,
        file: XRAY_BOOKLET_FILE,
        retrieved: bookletMeta.retrieved,
        sha256: bookletMeta.sha256,
      },
      moseley: XRAY_SOURCES.moseley,
      transcription: {
        file: "scripts/tables/subatomic/data/xray-data-booklet-table-1-2.csv",
        sha256: sha256(csvText),
      },
    },
    selection: {
      lines: ["Kalpha1", "Kbeta1"],
      moseley_tolerance_relative: 0.05,
      uncertainty_policy: "null plus uncertainty_not_reported flag",
    },
    counts: { elements: elements.length, lines: elements.length * 2 },
    elements,
  };
}

export const serializeXray = (doc) => `${JSON.stringify(doc, null, 2)}\n`;
