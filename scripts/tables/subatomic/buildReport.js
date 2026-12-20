/** Human-readable summary of generated subatomic Reference_Tables. */
import { JS_PATH } from "./emitJs.js";
import { INC_PATH, JSON_PATH } from "./sources.js";
import * as F from "./sourcesFull.js";
import { CAPTURE_JSON_PATH } from "./sourcesCapture.js";
import { ION_JSON_PATH } from "./sourcesIon.js";
import { STOPPING_JSON_PATH } from "./sourcesStopping.js";
import { SPECTRA_JSON_PATH } from "./sourcesSpectra.js";
import { XRAY_JSON_PATH } from "./sourcesXray.js";

/** Print the generated table counts and output locations. */
export function reportBuild({
  doc,
  full,
  ion,
  capture,
  stopping,
  spectra,
  xray,
  fullOutput,
}) {
  const radioactive = doc.nuclides.filter((entry) => !entry.stable).length;
  console.log(
    `build: ${doc.nuclides.length} nuclides (${radioactive} radioactive) → ${JSON_PATH}, ${INC_PATH}, ${JS_PATH}`,
  );
  const ions = ion.counts;
  console.log(
    `build: Ionization_Table ${ions.nist_values} NIST values of ${ions.stages} stages (${ions.estimated} estimated), EA ${ions.ea_bound} bound, ${ions.ea_unbound} unbound, ${ions.ea_unlisted} unlisted → ${ION_JSON_PATH}, ionization.inc, src/data/ionization*.js`,
  );
  const captures = capture.counts;
  console.log(
    `build: Capture_Table ${captures.nuclides} nuclides (${captures.with_uncertainty} with an uncertainty, ${captures.limits} limits; np ${captures.channels.np}, na ${captures.channels.na}, nf ${captures.channels.nf}), ${captures.natural_elements} natural rows → ${CAPTURE_JSON_PATH}, capture.inc`,
  );
  const stops = stopping.counts;
  console.log(
    `build: Stopping_Table dry air ${stops.electron} electron, ${stops.proton} proton, ${stops.alpha} alpha rows; water/argon ESTAR ${stops.water_electron}/${stops.argon_electron}, ASTAR ${stops.water_alpha}/${stops.argon_alpha}; Range_Scale default ${stopping.range_scale.default} → ${STOPPING_JSON_PATH}, stopping.inc, src/data/stopping.js`,
  );
  console.log(
    `build: Spectral_Table ${spectra.counts.elements} elements (${spectra.counts.lines} NIST lines; hydrogen Rydberg) → ${SPECTRA_JSON_PATH}, spectra.inc`,
  );
  console.log(
    `build: Xray_Table ${xray.counts.elements} elements, ${xray.counts.lines} K lines → ${XRAY_JSON_PATH}, xray.inc`,
  );
  const counts = full.counts;
  console.log(
    `build: Full_Tier ${counts.entries} nuclides (${counts.ground_states} ground states, ${counts.isomers} isomers, ${counts.unbound} unbound, ${counts.modes} modes) → ${F.FULL_JSON_PATH}, ${F.FULL_BIN_PATH} (${fullOutput.bin.length} B), ${F.FULL_INC_PATH}, ${F.FULL_PAGE_PATH}`,
  );
}
