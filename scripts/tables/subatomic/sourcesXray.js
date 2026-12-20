/*
 * Xray_Table source and paths (subatomic-expansion task 7.1, Req 7.3).
 * Table 1-2 is cached for provenance; its selected Kα1/Kβ1 values are
 * transcribed in a committed CSV because the booklet table is PDF-only.
 * @module scripts/tables/subatomic/sourcesXray
 */
import { join } from "node:path";
import { ROOT, cached, fetchSources } from "./sources.js";

export const XRAY_JSON_PATH = join(ROOT, "reference", "xray.subatomic.v1.json");
export const XRAY_INC_PATH = join(
  ROOT,
  "wasm-kernel",
  "src",
  "tables",
  "xray.inc",
);
export const XRAY_CSV_PATH = join(
  ROOT,
  "scripts",
  "tables",
  "subatomic",
  "data",
  "xray-data-booklet-table-1-2.csv",
);
export const XRAY_BOOKLET_FILE = "xray-data-booklet-table-1-2.pdf";
export const XRAY_BOOKLET_URL = "https://xdb.lbl.gov/Section1/Table_1-2.pdf";
export const XRAY_ELEMENTS = Object.freeze([
  [11, "Na"],
  [12, "Mg"],
  [15, "P"],
  [16, "S"],
  [17, "Cl"],
  [18, "Ar"],
  [19, "K"],
  [20, "Ca"],
  [26, "Fe"],
  [29, "Cu"],
  [35, "Br"],
  [53, "I"],
]);
export const XRAY_SOURCES = Object.freeze({
  xray_data_booklet: {
    citation:
      "A. C. Thompson et al., X-Ray Data Booklet, 3rd ed., LBNL/PUB-490 Rev. 3 (2009), Table 1-2",
    url: "https://xdb.lbl.gov/Section1/Sec_1-2.html",
    table_url: XRAY_BOOKLET_URL,
    based_on: {
      citation:
        "J. A. Bearden, “X-Ray Wavelengths”, Rev. Mod. Phys. 39, 78 (1967)",
      doi: "10.1103/RevModPhys.39.78",
    },
    energy_uncertainty:
      "Table 1-2 states no energy uncertainties; values retain the printed precision and carry uncertainty_not_reported.",
  },
  moseley: {
    citation: "Moseley K-alpha trend, E approximately 10.2 eV times (Z - 1)^2",
    url: "https://hyperphysics.phy-astr.gsu.edu/hbasees/quantum/moseley.html",
    coefficient_ev: "10.2",
  },
});
const sourceFiles = () => [{ file: XRAY_BOOKLET_FILE, url: XRAY_BOOKLET_URL }];
export const xrayCached = () => cached([XRAY_BOOKLET_FILE]);
export const fetchXray = (opts) => fetchSources(sourceFiles(), opts);
