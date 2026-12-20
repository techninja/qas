/**
 * Track inspection's words (subatomic-expansion task 13.22; Req 47.2, 47.3,
 * 47.5; design Component 26 "Track inspection"; split from trackDetails.js,
 * which re-exports it). Pure, over Decay, Capture and Interaction_Event
 * rows (radiationLinks.js) and Track_Index records (trackIndex.js).
 *
 * - `entryText`: an event-list row, its line and its detail.
 * - `parentText`: the event that emitted a particle: a decay with its mode,
 *   nuclides and Q, a capture with its target and E*, an interaction, or
 *   a source or a beam; `eventWhy` its Illustrative_Marker's reason, and
 *   `entryWhy` an event-list entry's.
 * - `endText`: how a track ended (the kernel's ends: an α or a proton
 *   stopped becomes He²⁺ or H⁺, an electron is captured by an ion or joins
 *   the gas, a positron annihilates, a particle escapes after one box
 *   diagonal).
 * - `csdaRange`: the Stopping_Table's CSDA range (`#data/stopping.js`) in
 *   (ln E, ln R); below the table's first energy it is that row's range,
 *   an upper bound. `lengthText` writes it.
 * @module sim/trackText
 */
import { AIR_DENSITY_G_CM3, STOPPING } from "#data/stopping.js";
import {
  DECAY_COLUMNS,
  DECAY_FLAGS,
  DECAY_MODES,
} from "#sim/simCoreDecayCmds.js";
import { CAPTURE_COLUMNS, CAPTURE_FLAGS } from "#sim/simCoreCaptureCmds.js";
import { INTERACT_COLUMNS, INTERACT_TYPES } from "#sim/simCoreParticleCmds.js";
import { nuclideText as nuc } from "#sim/nuclideFormat.js";
import { energyLabel } from "#sim/radiationHistogramLines.js";
import { KIND_STYLES } from "#sim/radiationHistogramKinds.js";
import { sciText } from "#sim/rendererTracksLegend.js";

const col = (/** @type {readonly string[]} */ c, /** @type {string} */ k) => Object.fromEntries(k.split(' ').map((x) => [x, c.indexOf(x)])); // prettier-ignore
/** The Decay and Capture_Event columns read, by name. */
export const DECAY_COL = col(DECAY_COLUMNS, 'frame slot z0 n0 z1 n1 mode q_kev level_kev flags n_particles first_particle'); // prettier-ignore
export const CAPTURE_COL = col(CAPTURE_COLUMNS, 'frame particle kind z0 n0 z1 n1 e_star_kev n_gamma flags'); // prettier-ignore
const [D, C, I] = [DECAY_COL, CAPTURE_COL, col(INTERACT_COLUMNS, "type kind")];
/** Kind names by code. */
export const KIND_NAMES = Object.freeze(['photon', 'electron', 'positron', 'α particle', 'neutron', 'proton']); // prettier-ignore
const AN = [false, true, false, true, false, false];
const MODE = /** @type {Record<string, string>} */ ({ alpha: 'α', 'beta-': 'β⁻', 'beta+': 'β⁺', gamma: 'γ', '3He': '³He', 'p+alpha': 'p + α' }); // prettier-ignore
/** The Stopping_Table rows and their NIST source by kind code (a positron takes the electron's). */
const TABLE = [null, ['electron', 'ESTAR'], ['electron', 'ESTAR'], ['alpha', 'ASTAR'], null, ['proton', 'PSTAR']]; // prettier-ignore
/** Why a parent's energies or the air range carry the Illustrative_Marker. */
export const WHY = Object.freeze({
  decay:
    "Illustrative energies: a nuclide known only from the full tables (ground state to ground state, estimated masses) or liquid-drop masses",
  capture:
    "Illustrative energies: the capture γ rays split E* by illustrative draws",
  range: (/** @type {number} */ rs) => `Illustrative: the Range_Scale ${sciText(rs)} shortens every charged range so a track fits the box; the real range in dry air is the table's`, // prettier-ignore
  deposition:
    "Illustrative: an external source or beam electron/positron uses a 100 pm encounter region in place of material cross sections, assigns Range_Scale-shortened ESTAR loss to one nearby atom (H/O as water, Ar as argon, otherwise dry air), and can spawn tracked delta electrons",
});

/** @typedef {import('#sim/radiationLinks.js').RadiationEvent} RadiationEvent */
/** @typedef {import('#sim/trackIndex.js').TrackRecord} TrackRecord */

const modeOf = (/** @type {Float64Array} */ r) => MODE[DECAY_MODES[r[D.mode]]] ?? DECAY_MODES[r[D.mode]] ?? 'decay'; // prettier-ignore
const by = (/** @type {Float64Array} */ r) => (r[C.kind] === 5 ? "p" : "n");
/** "an α particle", "a positron". @param {number} k */
export const aKind = (k) =>
  `${AN[k] ? "an" : "a"} ${KIND_NAMES[k] ?? "particle"}`;

/** A length in cm as "4.1 cm", "2.4 mm", "37 µm", "1.2 m", "59 nm", "590 pm". @param {number} cm */
export function lengthText(cm) {
  const [v, u] = cm >= 100 ? [cm / 100, 'm'] : cm >= 1 ? [cm, 'cm'] : cm >= 0.1 ? [cm * 10, 'mm'] : cm >= 1e-4 ? [cm * 1e4, 'µm'] : cm >= 1e-7 ? [cm * 1e7, 'nm'] : [cm * 1e10, 'pm']; // prettier-ignore
  return `${Number(v.toPrecision(2))} ${u}`;
}

/**
 * The CSDA range in dry air of kind `k` at `keV`, cm, and whether `keV`
 * lies below the table (the range is then the first row's, a bound); null
 * for a kind with no row (photon, neutron).
 * @param {number} k @param {number} keV
 */
export function csdaRange(k, keV) {
  const t = TABLE[k] && STOPPING[/** @type {'electron'} */ (TABLE[k][0])];
  if (!t) return null;
  const e = Math.min(Math.max(keV / 1e3, t.tMev[0]), t.tMev[t.tMev.length - 1]);
  let i = 1;
  while (i < t.tMev.length - 1 && t.tMev[i] < e) i++;
  const f = Math.log(e / t.tMev[i - 1]) / Math.log(t.tMev[i] / t.tMev[i - 1]);
  const g = Math.exp(
    Math.log(t.range[i - 1]) + f * Math.log(t.range[i] / t.range[i - 1]),
  );
  return { cm: g / AIR_DENSITY_G_CM3, below: keV / 1e3 < t.tMev[0], firstKeV: t.tMev[0] * 1e3, source: TABLE[k][1] }; // prettier-ignore
}

/** How a track ended. @param {TrackRecord} r */
export function endText(r) {
  if (r.end === "annihilated") return "annihilated into two 511 keV photons";
  if (r.end === "captured")
    return r.kind === 5 ? "captured by a nucleus" : "captured by an ion";
  if (r.end === 'escaped') return `escaped after one box diagonal with ${energyLabel(r.endKeV, r.kind)} left`; // prettier-ignore
  if (r.end === 'stopped') return { 3: 'stopped and became He²⁺', 5: 'stopped and became H⁺' }[r.kind] ?? 'stopped and joined the gas'; // prettier-ignore
  return "still in flight";
}

/** The event that emitted a particle, in words; `short` for a list row. @param {RadiationEvent | null} ev */
export function parentText(ev, short = false) {
  const r = ev?.row;
  if (!ev || !r) return short ? "source or beam" : "a source or a beam";
  if (ev.type === 'decay')
    return short ? `${nuc(r[D.z0], r[D.n0])} ${modeOf(r)} decay` : `${nuc(r[D.z0], r[D.n0])} ${modeOf(r)} decay → ${nuc(r[D.z1], r[D.n1])}, Q ${energyLabel(r[D.q_kev])}, frame ${ev.frame}`; // prettier-ignore
  if (ev.type === 'capture')
    return short ? `${by(r)} + ${nuc(r[C.z0], r[C.n0])} capture` : `${by(r)} + ${nuc(r[C.z0], r[C.n0])} → ${nuc(r[C.z1], r[C.n1])} capture, E* ${energyLabel(r[C.e_star_kev])}, frame ${ev.frame}`; // prettier-ignore
  const what = INTERACT_TYPES[r[I.type]] ?? "interaction";
  return short ? what : `${what} by ${aKind(r[I.kind])}, frame ${ev.frame}`;
}

/** The Illustrative_Marker reason of an event's energies, or undefined. @param {RadiationEvent | null} ev */
export function eventWhy(ev) {
  if (ev?.type === "decay" && ev.row[D.flags] & DECAY_FLAGS.ILLUSTRATIVE)
    return WHY.decay;
  if (ev?.type === "capture" && ev.row[C.flags] & CAPTURE_FLAGS.SPLIT)
    return WHY.capture;
  return undefined;
}

/** An event-list entry's Illustrative_Marker reason (a birth's from its parent), or undefined. @param {any} e */
export const entryWhy = (e) => eventWhy(e.type === "birth" ? e.event : e);

/**
 * A birth's frame: its parent event's, which is exact, else its delivery's
 * (up to one Snapshot's frames late, task 13.17). @param {any} e
 */
export const bornFrame = (e) => e.event?.frame ?? e.frame;

/** An event-list row: its line and its detail. @param {any} e */
export function entryText(e) {
  if (e.type === 'birth')
    return { main: `${KIND_STYLES[e.kind]?.glyph ?? '?'} ${energyLabel(e.keV, e.kind)}`, sub: `${parentText(e.event, true)} · frame ${bornFrame(e)}` }; // prettier-ignore
  const r = e.row;
  if (e.type === 'decay')
    return { main: `${nuc(r[D.z0], r[D.n0])} ${modeOf(r)} decay → ${nuc(r[D.z1], r[D.n1])}`, sub: `Q ${energyLabel(r[D.q_kev])} · frame ${e.frame}` }; // prettier-ignore
  return { main: `${by(r)} + ${nuc(r[C.z0], r[C.n0])} → ${nuc(r[C.z1], r[C.n1])}`, sub: `E* ${energyLabel(r[C.e_star_kev])} · frame ${e.frame}` }; // prettier-ignore
}
