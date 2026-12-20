/**
 * What track inspection says (subatomic-expansion task 13.22; Req 47.2, 47.3,
 * 47.5; design Component 26 "Track inspection"), over a real store fed one
 * Radiation_Delivery: a ³H β⁻ decay and its electron, captured by an ion,
 * and a source α that stopped. The α's card at the default Range_Scale
 * gives its path as air with the Illustrative_Marker and the real ASTAR
 * range; the electron's names its parent decay with its Q; a decay entry
 * highlights its particle's track; the list rows; the CSDA range below the
 * table is a bound. A decay flagged illustrative marks its electron's
 * energy, its parent row and its list entries (task 13.24, Req 23.1).
 * **Validates: Requirements 47.2, 47.3, 47.5, 23.1**
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { RANGE_SCALE_DEFAULT } from "#data/stopping.js";
import {
  DECAY_COLUMNS,
  DECAY_FLAGS,
  DECAY_STRIDE,
} from "./simCoreDecayCmds.js";
import { TRACK_FLAG, TRACK_KIND_SHIFT } from "./simProtocolTracks.js";
import {
  createRadiationStore,
  eventList,
  ingestRadiation,
  trackOf,
} from "./radiationStore.js";
import {
  WHY,
  csdaRange,
  entryText,
  entryTrack,
  entryWhy,
  pickDetails,
} from "./trackDetails.js";

const { START, END, CAPTURE } = TRACK_FLAG;
/** One delivery: the ³H β⁻ decay (with `flags`) of atom 40 emitting particles 10 (e⁻) and 11 (ν̄), and an α (12) from a source. */
function store(flags = 0) {
  const row = Array(DECAY_STRIDE).fill(0);
  const set = { frame: 1234, slot: 40, z0: 1, n0: 2, z1: 2, n1: 1, mode: 1, q_kev: 18.59202, flags, n_particles: 2, first_particle: 10, parent_particle: -1 }; // prettier-ignore
  for (const [k, x] of Object.entries(set)) row[DECAY_COLUMNS.indexOf(k)] = x;
  const v = (/** @type {number} */ id, /** @type {number} */ kind, /** @type {number[][]} */ pts) => pts.flatMap(([x, ke, f]) => [id, x, 0, 0, ke, f | (kind << TRACK_KIND_SHIFT)]); // prettier-ignore
  const verts = [...v(10, 1, [[0, 14.2, START], [61, 0, END | CAPTURE]]), ...v(12, 3, [[100, 5485.56, START], [660, 1e-5, END]])]; // prettier-ignore
  const s = createRadiationStore();
  ingestRadiation(s, {
    epoch: 1, frame: 1236, decayEvents: Float64Array.from(row), nDecay: 1, captureEvents: new Float64Array(0), nCapture: 0, interactEvents: new Float64Array(0), nInteract: 0, // prettier-ignore
    births: Float64Array.from([10, 1, 14.2, 0, 0, 0, 12, 3, 5485.56, 100, 0, 0]), nBirths: 2,
    trackVerts: Float64Array.from(verts), nTrackVerts: verts.length / 6,
  }); // prettier-ignore
  return s;
}
const birth = (/** @type {any} */ s, /** @type {number} */ id) => eventList(s).find((e) => e.type === 'birth' && e.id === id); // prettier-ignore

test("an α at the default Range_Scale: its path as air, marked illustrative, and its real range", () => {
  const s = store();
  const d = pickDetails(
    { entry: birth(s, 12), rec: trackOf(s.index, 12) },
    RANGE_SCALE_DEFAULT,
  );
  assert.equal(d.title, "α particle · 5.49 MeV");
  assert.deepEqual(
    d.rows.map((r) => [r.label, r.text]),
    [
      ["Particle", "α particle, id 12"],
      ["Energy at birth", "5.49 MeV"],
      ["Path", "560 pm, about 4.1 cm of air at the Range_Scale 7.25×10⁷"],
      ["Real range in dry air", "4.2 cm, CSDA (NIST ASTAR)"],
      ["End", "stopped and became He²⁺"],
      ["From", "a source or a beam"],
      ["Born", "frame 1236"], // no parent event: the delivery's frame
    ],
  );
  assert.equal(d.rows[2].why, WHY.range(RANGE_SCALE_DEFAULT));
  assert.equal(pickDetails({ entry: birth(s, 12), rec: trackOf(s.index, 12) }, 1).rows[2].why, undefined, 'the true scale is not illustrative'); // prettier-ignore
});

test("an electron names its parent decay; a decay entry highlights its particle; the list rows", () => {
  const s = store();
  const e = pickDetails(
    { entry: birth(s, 10), rec: trackOf(s.index, 10) },
    RANGE_SCALE_DEFAULT,
  );
  assert.deepEqual([e.title, e.rows.find((r) => r.label === 'End')?.text, e.rows.find((r) => r.label === 'From')?.text], ['electron · 14.20 keV', 'captured by an ion', '³H β⁻ decay → ³He, Q 18.59 keV, frame 1234']); // prettier-ignore
  assert.equal(
    e.rows.find((r) => r.label === "External e± model"),
    undefined,
    "a decay electron does not use the external source model",
  );
  const list = eventList(s);
  assert.deepEqual(
    list.map((x) => entryText(x)),
    [
      { main: "α 5.49 MeV", sub: "source or beam · frame 1236" },
      { main: "e⁻ 14.20 keV", sub: "³H β⁻ decay · frame 1234" }, // its decay's frame, exact
      { main: "³H β⁻ decay → ³He", sub: "Q 18.59 keV · frame 1234" },
    ],
  );
  const decay = list[2];
  assert.equal(
    entryTrack(decay, s.index),
    trackOf(s.index, 10),
    "its electron, the first charged particle",
  );
  const dd = pickDetails({ entry: decay, rec: null }, RANGE_SCALE_DEFAULT);
  assert.deepEqual(
    dd.rows.map((r) => r.text),
    ["18.59 keV", "2: ids 10–11", "id 40", "1234"],
  );
  const nu = pickDetails({ entry: { type: 'birth', frame: 1, id: 11, kind: 0, keV: 511, event: null }, rec: null }, RANGE_SCALE_DEFAULT); // prettier-ignore
  assert.equal(nu.rows[2].text, "none: a photon leaves no ionisation track");
});

test("the CSDA range is the table’s, a bound below its first energy", () => {
  assert.deepEqual([csdaRange(0, 511), csdaRange(4, 100)], [null, null]);
  const lo = /** @type {any} */ (csdaRange(1, 5));
  assert.deepEqual([lo.below, lo.firstKeV, lo.cm], [true, 10, /** @type {any} */ (csdaRange(1, 10)).cm]); // prettier-ignore
  const s = store();
  const rec = { ...trackOf(s.index, 10), keV: 5 };
  const rows = pickDetails({ entry: { ...birth(s, 10), keV: 5 }, rec: /** @type {any} */ (rec) }, 1e7).rows; // prettier-ignore
  assert.equal(rows.find((r) => r.label === 'Real range in dry air')?.text, 'under 2.4 mm (the table starts at 10.00 keV), CSDA (NIST ESTAR)'); // prettier-ignore
});

test("a source electron marks the external transport and cross-section model", () => {
  const e = { type: "birth", frame: 9, id: 90, kind: 1, keV: 100, event: null };
  const row = pickDetails({ entry: e, rec: null }, RANGE_SCALE_DEFAULT).rows.find((r) => r.label === 'External e± model'); // prettier-ignore
  assert.deepEqual(row, {
    label: "External e± model",
    text: "nearby-atom stopping, cross sections and tracked δ electrons",
    why: WHY.deposition,
  });
  assert.match(row.why, /100 pm.*cross sections.*Range_Scale-shortened ESTAR.*one nearby atom/); // prettier-ignore
});

test("an illustrative parent marks the birth energy, the parent and the list entries", () => {
  const mark = (/** @type {any} */ s) => pickDetails({ entry: birth(s, 10), rec: trackOf(s.index, 10) }, RANGE_SCALE_DEFAULT).rows.filter((r) => r.why).map((r) => [r.label, r.why]); // prettier-ignore
  assert.deepEqual(mark(store()), [['Path', WHY.range(RANGE_SCALE_DEFAULT)]], 'a Detailed_Tier decay'); // prettier-ignore
  const s = store(DECAY_FLAGS.ILLUSTRATIVE);
  assert.deepEqual(mark(s), [['Energy at birth', WHY.decay], ['Path', WHY.range(RANGE_SCALE_DEFAULT)], ['From', WHY.decay]]); // prettier-ignore
  assert.deepEqual(eventList(s).map(entryWhy), [undefined, WHY.decay, WHY.decay], 'the source α, the electron, the decay'); // prettier-ignore
  assert.deepEqual(eventList(store()).map(entryWhy), [
    undefined,
    undefined,
    undefined,
  ]);
});
