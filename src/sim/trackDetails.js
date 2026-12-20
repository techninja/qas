/**
 * What track inspection says about a pick (subatomic-expansion task 13.22;
 * Req 47.2, 47.3, 47.5; design Component 26 "Track inspection"). Pure, over
 * the store's event-list entries (radiationLinks.js) and Track_Index
 * records (trackIndex.js); the words are trackText.js, re-exported here.
 *
 * - `pickDetails`: the details card. A birth: its kind and id, its birth
 *   energy (the Particle_Birth's, Req 47.7; with its parent's
 *   Illustrative_Marker, task 13.24), its path in pm and as air at
 *   the Range_Scale (with the Illustrative_Marker while the Range_Scale is
 *   not 1), its real CSDA range in dry air, its end, its parent (from
 *   `links`) and its frame; a photon or a neutron has no track. A decay:
 *   mode, nuclides, Q and the fed level, its particles and its atom. A
 *   capture: projectile, target, product, E* and its γ rays.
 * - `entryTrack`: the record an entry highlights: a birth's own, a decay's
 *   first charged particle's, a capture's projectile's (a proton's).
 * - `birthEntry`: the entry of a track picked on the canvas.
 * @module sim/trackDetails
 */
import { energyLabel } from "#sim/radiationHistogramLines.js";
import { sciText } from "#sim/rendererTracksLegend.js";
import { trackOf } from "#sim/trackIndex.js";
import {
  CAPTURE_COL as C,
  DECAY_COL as D,
  KIND_NAMES,
  WHY,
  aKind,
} from "#sim/trackText.js";
import {
  bornFrame,
  csdaRange,
  endText,
  entryText,
  eventWhy,
  lengthText,
} from "#sim/trackText.js";
import { parentText } from "#sim/trackText.js";

export * from "#sim/trackText.js";

/** @typedef {import('#sim/trackIndex.js').TrackRecord} TrackRecord */
/** @typedef {{ label: string, text: string, why?: string }} DetailRow  `why`: an Illustrative_Marker's reason */

/** The event-list entry of a track picked on the canvas. @param {TrackRecord} r */
export const birthEntry = (r) => ({ type: 'birth', frame: r.frame, id: r.id, kind: r.kind, keV: r.keV, event: r.parent }); // prettier-ignore

/** The Track_Index record entry `e` highlights, or null. @param {any} e @param {import('#sim/trackIndex.js').TrackIndex} ix */
export function entryTrack(e, ix) {
  if (e.type === "birth") return trackOf(ix, e.id);
  if (e.type === "capture") return trackOf(ix, e.row[C.particle]);
  for (let k = 0; k < e.row[D.n_particles]; k++) {
    const r = trackOf(ix, e.row[D.first_particle] + k);
    if (r) return r;
  }
  return null;
}

/** The path of `pm` as air at the Range_Scale `rs` (NaN: not read yet). @param {number} pm @param {number} rs */
function pathText(pm, rs) {
  const p = pm >= 0.01 ? `${Number(pm.toPrecision(3))} pm` : "under 0.01 pm";
  if (!(rs >= 0)) return `${p}; the Range_Scale is not read yet`;
  if (rs === 0) return `${p}; the Range_Scale is 0, so nothing slowed it`;
  if (rs === 1) return `${p}, its true length`;
  return `${p}, about ${lengthText(pm * rs * 1e-10)} of air at the Range_Scale ${sciText(rs)}`;
}

/** A birth's rows. @param {any} e @param {TrackRecord | null} r @param {number} rs */
function birthRows(e, r, rs) {
  /** @type {DetailRow[]} */
  const rows = [
    {
      label: "Particle",
      text: `${KIND_NAMES[e.kind] ?? "particle"}, id ${e.id}`,
    },
    {
      label: "Energy at birth",
      text: energyLabel(e.keV, e.kind),
      why: eventWhy(e.event),
    },
  ];
  if (!e.event && (e.kind === 1 || e.kind === 2))
    rows.push({ label: 'External e± model', text: 'nearby-atom stopping, cross sections and tracked δ electrons', why: WHY.deposition }); // prettier-ignore
  const table = csdaRange(e.kind, e.keV);
  if (!table)
    rows.push({ label: 'Track', text: `none: ${aKind(e.kind)} leaves no ionisation track` }); // prettier-ignore
  else if (!r) rows.push({ label: "Track", text: "no longer indexed" });
  else {
    rows.push({ label: 'Path', text: pathText(r.pathPm, rs), why: rs > 0 && rs !== 1 ? WHY.range(rs) : undefined }); // prettier-ignore
    const real = table.below ? `under ${lengthText(table.cm)} (the table starts at ${energyLabel(table.firstKeV)})` : lengthText(table.cm); // prettier-ignore
    rows.push({
      label: "Real range in dry air",
      text: `${real}, CSDA (NIST ${table.source})`,
    });
    rows.push({ label: "End", text: endText(r) });
  }
  rows.push({
    label: "From",
    text: parentText(e.event),
    why: eventWhy(e.event),
  });
  rows.push({ label: "Born", text: `frame ${bornFrame(e)}` });
  return rows;
}

/**
 * The details card of `pick`: its title and rows.
 * @param {{ entry: any, rec: TrackRecord | null }} pick @param {number} rangeScale
 * @returns {{ title: string, rows: DetailRow[] }}
 */
export function pickDetails({ entry: e, rec }, rangeScale) {
  if (e.type === 'birth') return { title: `${KIND_NAMES[e.kind] ?? 'particle'} · ${energyLabel(e.keV, e.kind)}`, rows: birthRows(e, rec, rangeScale) }; // prettier-ignore
  const r = e.row;
  const why = eventWhy(e);
  const frame = { label: "Frame", text: String(e.frame) };
  if (e.type === 'capture')
    return { title: entryText(e).main, rows: [{ label: 'Excitation', text: `E* ${energyLabel(r[C.e_star_kev])}`, why }, { label: 'Photons', text: `${r[C.n_gamma]} γ` }, frame] }; // prettier-ignore
  const level =
    r[D.level_kev] > 0
      ? `, feeding the ${energyLabel(r[D.level_kev])} level`
      : "";
  const n = r[D.n_particles];
  const ids =
    n > 0
      ? `${n}: ids ${r[D.first_particle]}–${r[D.first_particle] + n - 1}`
      : "none";
  const atom =
    r[D.slot] >= 0
      ? `id ${r[D.slot]}`
      : r[D.z0] === 0
        ? "none: a free neutron"
        : "none";
  return { title: entryText(e).main, rows: [{ label: 'Q', text: `${energyLabel(r[D.q_kev])}${level}`, why }, { label: 'Particles', text: ids }, { label: 'Atom', text: atom }, frame] }; // prettier-ignore
}
