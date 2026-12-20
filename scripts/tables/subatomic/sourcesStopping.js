/**
 * Stopping_Table sources, paths and downloads (subatomic-expansion tasks
 * 3.27 and 7.2, Req 34.2, 7.4, 12.5; design Component 5 "Continuous slowing-down" and the
 * research note on PDG 2024 ch. 34 and NIST ESTAR/PSTAR/ASTAR).
 *
 * - The text output of the NIST ESTAR, PSTAR and ASTAR programs for
 *   material 104, "Air, Dry (near sea level)", with the default energies.
 *   The forms (`/PhysRefData/Star/Text/{E,P,A}STAR.html`) post
 *   multipart/form-data to `/cgi-bin/Star/e_table.pl` and `ap_table.pl`;
 *   the text versions `e_table-t.pl` and `ap_table-t.pl` take the same
 *   fields as an `application/x-www-form-urlencoded` POST (`FORMS`), which
 *   is what `/usr/bin/curl --data` sends.
 * - The PDG 2024 "Atomic and nuclear properties" page of dry air (1 atm),
 *   for the radiation length X₀ in g/cm² that the Highland angle needs.
 *
 * Each page is cached (not committed) in the Nuclide_Table cache
 * `.check/tables/subatomic/sources/` with its URL, the POST fields, the
 * retrieval date and the SHA-256 in the same `manifest.json`. The NIST
 * pages carry Cloudflare's per-request challenge tokens, so they are stored
 * with those blanked (`canonicalNcnr`, task 3.22) and the SHA-256 is of
 * that form.
 * @module scripts/tables/subatomic/sourcesStopping
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { CACHE, ROOT } from "./sources.js";
import { fetchStoppingFiles } from "./sourcesStoppingFetch.js";
import {
  MATERIAL_FORMS,
  MATERIAL_SOURCES,
} from "./sourcesStoppingMaterials.js";

export const STOPPING_JSON_PATH = join(
  ROOT,
  "reference",
  "stopping.subatomic.v1.json",
);
export const STOPPING_INC_PATH = join(
  ROOT,
  "wasm-kernel",
  "src",
  "tables",
  "stopping.inc",
);
export const STOPPING_PAGE_PATH = join(ROOT, "src", "data", "stopping.js");
const STAR = "https://physics.nist.gov/cgi-bin/Star/";
/**
 * The cached pages: the cache file, the URL and, for a NIST program, the
 * POST fields (material 104, dry air near sea level, default energies).
 */
export const FORMS = Object.freeze({
  electron: {
    source: "estar",
    file: "nist-estar-air-104.html",
    url: `${STAR}e_table-t.pl`,
    form: "matno=104&ShowDefault=on",
  },
  proton: {
    source: "pstar",
    file: "nist-pstar-air-104.html",
    url: `${STAR}ap_table-t.pl`,
    form: "prog=PSTAR&matno=104&ShowDefault=on",
  },
  alpha: {
    source: "astar",
    file: "nist-astar-air-104.html",
    url: `${STAR}ap_table-t.pl`,
    form: "prog=ASTAR&matno=104&ShowDefault=on",
  },
  air: {
    source: "pdg_air",
    file: "pdg-2024-air-dry-1atm.html",
    url: "https://pdg.lbl.gov/2024/AtomicNuclearProperties/HTML/air_dry_1_atm.html",
    form: null,
  },
  ...MATERIAL_FORMS,
});
export const STOPPING_SOURCES = {
  estar: {
    citation:
      "M. J. Berger, J. S. Coursey, M. A. Zucker and J. Chang, ESTAR: Computer Programs for Calculating Stopping-Power and Range Tables for Electrons, NIST Standard Reference Database 124 (NIST, Gaithersburg, MD; data last updated July 2017); method in M. J. Berger, NISTIR 4999 (1992) and ICRU Report 37 (1984). Material 104, Air, Dry (near sea level)",
    doi: "10.18434/T4NC7P",
  },
  pstar: {
    citation:
      "M. J. Berger, J. S. Coursey, M. A. Zucker and J. Chang, PSTAR: Computer Programs for Calculating Stopping-Power and Range Tables for Protons, NIST Standard Reference Database 124 (data last updated July 2017); ICRU Report 49 (1993). Material 104, Air, Dry (near sea level)",
    doi: "10.18434/T4NC7P",
  },
  astar: {
    citation:
      "M. J. Berger, J. S. Coursey, M. A. Zucker and J. Chang, ASTAR: Computer Programs for Calculating Stopping-Power and Range Tables for Helium Ions, NIST Standard Reference Database 124 (data last updated July 2017); ICRU Report 49 (1993). Material 104, Air, Dry (near sea level)",
    doi: "10.18434/T4NC7P",
  },
  pdg_air: {
    citation:
      'Particle Data Group, S. Navas et al., Phys. Rev. D 110, 030001 (2024): Atomic and nuclear properties of air (dry, 1 atm), the radiation length X0 in g/cm2; the multiple-scattering angle is ch. 34 (D. E. Groom and S. R. Klein, "Passage of particles through matter", rev. 2023), eq. 34.15 (Highland)',
    doi: "10.1103/PhysRevD.110.030001",
  },
  ...MATERIAL_SOURCES,
};

/** True when every page is cached. */
export const stoppingCached = () =>
  Object.values(FORMS).every((f) => existsSync(join(CACHE, f.file)));

/** Fetch every source page that is missing, or all pages with `refresh`. */
export const fetchStopping = (options) => fetchStoppingFiles(FORMS, options);
