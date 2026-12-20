/**
 * Track inspection (subatomic-expansion task 13.22; Req 47.1–47.6; design
 * Component 26 "Track inspection"), with the real toolbar, the page's
 * `analysis` binding and the sim canvas's pointer binding
 * (`bindPointerEvents`), at 1024 × 768 and 768 × 1024. Playwright mouse
 * taps land on the canvas over a drawn view of a 2000 × 1200 box; each
 * delivery goes to the store (the panel's or the chamber's hold) and to
 * the Track_Buffer, as on the page:
 * - in the Tracks mode a tap within 24 px of a source α's track, at the
 *   default Range_Scale, shows its kind, energy, path as air with the
 *   Illustrative_Marker, real range, end and parent; an atom under the tap
 *   is selected instead; a tap farther off empties the Selection;
 * - the highlight is drawn past the fade, on a real canvas, until Close;
 * - in the Cloud_Chamber_View a tap picks the track even over an atom and
 *   opens the closed panel in its Tracks mode;
 * - the 50-row list: 44 px rows, one roving tab stop moved by the arrow
 *   keys, Home and End; Enter picks a row (its details and its track
 *   highlighted), a tap picks a decay (its electron's track); a faded
 *   track's row shows its details and lights nothing; Close by Space.
 * **Validates: Requirements 47.1, 47.2, 47.3, 47.4, 47.5, 47.6**
 */
import { expect } from "@open-wc/testing";
import { resetMouse, sendKeys, sendMouse } from "@web/test-runner-commands";
import SimState from "#store/SimState.js";
import { bridge } from "#sim/wasmBridgeState.js";
import { setLastView } from "#sim/renderPick.js";
import { notifyTrackDelivery } from "#sim/snapshotTick.js";
import {
  drawTracks,
  ingestTracks,
  trackPassStats,
} from "#sim/rendererTracks.js";
import { setLegendRangeScale } from "#sim/rendererTracksLegend.js";
import { heldPick, heldTrack, releasePick } from "#sim/rendererTracksPick.js";
import { TRACK_FLAG, TRACK_KIND_SHIFT } from "#sim/simProtocolTracks.js";
import { DECAY_COLUMNS, DECAY_STRIDE } from "#sim/simCoreDecayCmds.js";
import {
  bindPointerEvents,
  pointerTrapTool,
} from "#pages/sandbox/sandboxFieldPointer.js";
import { setCloudChamber } from "#pages/sandbox/sandboxCloudChamber.js";
import { REDRAW_MS } from "./radiationAnalysisModes.js";
import { $, TABLETS, box, content, delivery, item, leave, page, panel, settle, styles } from './radiationAnalysisTestKit.js'; // prettier-ignore

const { START, END, CAPTURE } = TRACK_FLAG;
const wait = (/** @type {number} */ ms) =>
  new Promise((r) => setTimeout(r, ms));
/** @type {HTMLCanvasElement} */
let canvas;
let epoch = 500;
/** The view: box (x, y) → canvas (w/2 + (x − 1000)/2, h/2 + (y − 600)/2), with atom 77 at box (1300, 560). */
function show(/** @type {number} */ w, /** @type {number} */ h) {
  Object.assign(canvas, { width: w, height: h });
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px`;
  const atom = Object.assign(Object.create({ id: 77 }), {
    _sx: w / 2 + 150,
    _sy: h / 2 - 20,
  });
  const v = { box: [2000, 1200, 0], focus: [1000, 600, 0], zoom: 1, atoms: [atom], byId: new Map([[77, atom]]), xf: { cx: w / 2, cy: h / 2, ppm: 0.5, zoom: 1, persp: false, camDist: 1, focus: [1000, 600, 0], panX: 0, panY: 0 } }; // prettier-ignore
  setLastView(v);
  return v;
}
/** A delivery of a fresh epoch: a source α (id 12) along y 601 from x 1100 to 1660 (560 pm, stopped), and a ³H β⁻ decay (atom 40) whose electron (id 10) is captured. */
function deliver() {
  bridge.lastEpoch = ++epoch;
  const row = Array(DECAY_STRIDE).fill(0);
  for (const [k, x] of Object.entries({ frame: 30, slot: 40, z0: 1, n0: 2, z1: 2, n1: 1, mode: 1, q_kev: 18.59202, n_particles: 2, first_particle: 10, parent_particle: -1 })) row[DECAY_COLUMNS.indexOf(k)] = x; // prettier-ignore
  const v = (/** @type {number} */ id, /** @type {number} */ k, /** @type {number[][]} */ pts) => pts.flatMap(([x, y, ke, f]) => [id, x, y, 0, ke, f | (k << TRACK_KIND_SHIFT)]); // prettier-ignore
  const verts = [...v(10, 1, [[1100, 801, 14.2, START], [1160, 801, 0, END | CAPTURE]]), ...v(12, 3, [[1100, 601, 5485.56, START], [1380, 601, 3000, 0], [1660, 601, 1e-5, END]])]; // prettier-ignore
  const d = { ...delivery([[10, 1, 14.2], [12, 3, 5485.56]], 30, epoch), decayEvents: Float64Array.from(row), nDecay: 1, trackVerts: Float64Array.from(verts), nTrackVerts: verts.length / 6 }; // prettier-ignore
  notifyTrackDelivery(/** @type {any} */ (d));
  ingestTracks(/** @type {any} */ (d));
}
/** A Playwright mouse tap at canvas point (x, y), which must reach the canvas. */
async function tap(/** @type {number} */ x, /** @type {number} */ y) {
  expect(document.elementFromPoint(x, y), `the canvas takes the tap at (${x}, ${y})`).to.equal(canvas); // prettier-ignore
  await sendMouse({ type: "move", position: [Math.round(x), Math.round(y)] });
  await sendMouse({ type: "down" });
  await sendMouse({ type: "up" });
  await wait(REDRAW_MS + 30);
  await settle();
}
/** The toolbar and the panel layer let taps through to the canvas behind them (as #panelLayer does on the page). */
async function open(
  /** @type {number} */ w,
  /** @type {number} */ h,
  panelOpen = true,
) {
  const m = await page(w, h);
  for (const el of [m.el.parentElement, document.getElementById('panelLayer')]) /** @type {HTMLElement} */ (el).style.pointerEvents = 'none'; // prettier-ignore
  if (panelOpen) {
    item(m.root, "analysis").click();
    await settle();
    /** @type {HTMLElement} */ (
      content().querySelector('[data-ra-tab="tracks"]')
    ).click();
    await wait(REDRAW_MS + 30);
  }
  return m;
}
const card = () => $("[data-ra-track-card]");
const rows = () => [...$('[data-ra-track-rows]').children].map((r) => [r.firstElementChild?.textContent, r.lastElementChild?.textContent]); // prettier-ignore
const events = () =>
  /** @type {HTMLElement[]} */ ([...$("[data-ra-events]").children]);
/** The pixel of a test canvas `c` at (x, y) after `drawTracks` on it. */
function drawn(
  /** @type {any} */ g,
  /** @type {number} */ x,
  /** @type {number} */ y,
) {
  const c = Object.assign(document.createElement("canvas"), {
    width: g.w,
    height: g.h,
  });
  drawTracks(/** @type {CanvasRenderingContext2D} */ (c.getContext("2d")), g);
  return [...(/** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).getImageData(x, y, 1, 1).data)]; // prettier-ignore
}

describe("Radiation_Analysis track inspection", () => {
  before(async () => {
    await styles();
    canvas = document.createElement("canvas");
    document.body.prepend(canvas);
    bindPointerEvents(canvas);
    setLegendRangeScale(7.25e7);
  });
  beforeEach(() => {
    Object.assign(SimState, { subatomic: true, paused: false, view: { mode: 'ortho', locality: 1 } }); // prettier-ignore
    pointerTrapTool().selectTool("explore");
  });
  afterEach(async () => {
    setCloudChamber(false);
    releasePick();
    await leave();
  });
  after(async () => {
    canvas.remove();
    setLegendRangeScale(NaN);
    bridge.lastEpoch = -1;
    await resetMouse();
  });

  it("a tapped α track: its details at the default Range_Scale, the atom first, the highlight past the fade", async function () {
    this.timeout(30000);
    for (const [w, h] of TABLETS) {
      const g = { view: show(w, h), w, h };
      await open(w, h);
      deliver();
      await wait(REDRAW_MS + 30);
      Object.assign(SimState, {
        selectedMoleculeIds: new Set([5]),
        selectedAtomId: 5,
      });
      await tap(w / 2 + 150, h / 2 - 20); // on atom 77, 20 px from the α
      expect([SimState.selectedAtomId, heldPick()], `${w}×${h}: the atom first`).to.deep.equal([77, null]); // prettier-ignore
      await tap(w / 2 + 250, h / 2 + 16); // 15.5 px below the α
      expect([card().hidden, $('[data-ra-track-title]').textContent, SimState.selectedAtomId]).to.deep.equal([false, 'α particle · 5.49 MeV', 77]); // prettier-ignore
      expect(rows()).to.deep.equal([
        ["Particle", "α particle, id 12"],
        ["Energy at birth", "5.49 MeV"],
        [
          "Path",
          "560 pm, about 4.1 cm of air at the Range_Scale 7.25×10⁷ illustrative",
        ],
        ["Real range in dry air", "4.2 cm, CSDA (NIST ASTAR)"],
        ["End", "stopped and became He²⁺"],
        ["From", "a source or a beam"],
        ["Born", "frame 30"],
      ]);
      expect($('[data-ra-track-rows] .illustrative-tag')?.getAttribute('aria-label')).to.match(/^illustrative: Illustrative: the Range_Scale 7\.25×10⁷ shortens/); // prettier-ignore
      expect(events().map((b) => b.getAttribute('aria-selected'))).to.deep.equal(['true', 'false', 'false']); // prettier-ignore
      await tap(w / 2 + 250, h / 2 + 40); // 39.5 px off: no track; empty space clears the Selection
      expect([SimState.selectedAtomId, heldPick()?.rec?.id]).to.deep.equal([
        null,
        12,
      ]);
      expect(drawn(g, w / 2 + 250, h / 2), 'the white core over the track').to.deep.equal([255, 255, 255, 255]); // prettier-ignore
      await wait(2100); // past t_max: the α has faded, the pick is still drawn
      const px = drawn(g, w / 2 + 250, h / 2 + 2);
      expect([trackPassStats().segments, trackPassStats().picked > 0, px], 'the amber halo past the fade').to.deep.equal([0, true, [251, 191, 36, 255]]); // prettier-ignore
      $("[data-ra-track-close]").click();
      await settle();
      expect([card().hidden, heldPick(), drawn(g, w / 2 + 250, h / 2)], 'closed: no pick, nothing drawn').to.deep.equal([true, null, [0, 0, 0, 0]]); // prettier-ignore
      await leave();
    }
  });

  it("in the Cloud_Chamber_View a tap picks the track over an atom and opens the panel in its Tracks mode", async function () {
    this.timeout(20000);
    for (const [w, h] of TABLETS) {
      show(w, h);
      await open(w, h, false);
      setCloudChamber(true); // holds the store (task 13.17)
      deliver();
      expect(panel(), "closed").to.equal(null);
      SimState.selectedAtomId = null;
      await tap(w / 2 + 150, h / 2 - 20); // on atom 77, which the chamber does not draw
      expect([content()?.mode, card().hidden, $('[data-ra-track-title]').textContent, SimState.selectedAtomId], `${w}×${h}`).to.deep.equal(['tracks', false, 'α particle · 5.49 MeV', null]); // prettier-ignore
      expect(heldTrack(epoch)?.id).to.equal(12);
      setCloudChamber(false);
      await leave();
    }
  });

  it("the event list: 44 px rows, a roving tab stop, Enter and a tap pick, a faded track lights nothing", async function () {
    this.timeout(30000);
    for (const [w, h] of TABLETS) {
      show(w, h);
      await open(w, h);
      deliver();
      await wait(REDRAW_MS + 30);
      const list = events();
      expect(list.map((b) => b.textContent)).to.deep.equal(['α 5.49 MeVsource or beam · frame 30', 'e⁻ 14.20 keV³H β⁻ decay · frame 30', '³H β⁻ decay → ³HeQ 18.59 keV · frame 30']); // prettier-ignore
      expect([$('[data-ra-events]').getAttribute('role'), list.map((b) => b.getAttribute('role')), list.map((b) => b.tabIndex)]).to.deep.equal(['listbox', ['option', 'option', 'option'], [0, -1, -1]]); // prettier-ignore
      for (const b of [...list, $("[data-ra-track-close]")]) {
        if (b.closest("[hidden]")) continue;
        b.scrollIntoView({ block: "nearest" });
        const r = box(b);
        expect([r.height >= 44, r.width >= 44, r.left >= 0 && r.right <= innerWidth], `${b.textContent} at ${w}×${h}`).to.deep.equal([true, true, true]); // prettier-ignore
      }
      list[0].focus();
      await sendKeys({ press: "ArrowDown" });
      expect([document.activeElement, list.map((b) => b.tabIndex)]).to.deep.equal([list[1], [-1, 0, -1]]); // prettier-ignore
      await sendKeys({ press: "End" });
      await sendKeys({ press: "Home" });
      await sendKeys({ press: "ArrowDown" });
      await sendKeys({ press: "Enter" });
      await wait(REDRAW_MS + 30);
      expect([$('[data-ra-track-title]').textContent, heldTrack(epoch)?.id, document.activeElement, list.map((b) => b.getAttribute('aria-selected'))], 'Enter picks the electron').to.deep.equal(['electron · 14.20 keV', 10, list[1], ['false', 'true', 'false']]); // prettier-ignore
      expect(
        [...$("[data-ra-track-rows]").children].some(
          (r) => r.firstElementChild?.textContent === "External e± model",
        ),
        "a decay electron does not claim the external source model",
      ).to.equal(false);
      expect(rows().find(([k]) => k === 'From')?.[1]).to.equal('³H β⁻ decay → ³He, Q 18.59 keV, frame 30'); // prettier-ignore
      list[2].click();
      await wait(REDRAW_MS + 30);
      expect([$('[data-ra-track-title]').textContent, heldTrack(epoch)?.id, rows().map(([k]) => k)], 'the decay lights its electron').to.deep.equal(['³H β⁻ decay → ³He', 10, ['Q', 'Particles', 'Atom', 'Frame']]); // prettier-ignore
      $("[data-ra-track-close]").focus();
      await sendKeys({ press: "Space" });
      await settle();
      expect([card().hidden, heldPick()]).to.deep.equal([true, null]);
      await wait(2100);
      list[0].click();
      await wait(REDRAW_MS + 30);
      expect([$('[data-ra-track-title]').textContent, heldPick()?.rec?.id, heldTrack(epoch), $('[data-ra-track-lit]').textContent], 'a faded track').to.deep.equal(['α particle · 5.49 MeV', 12, null, 'Its track has faded from the canvas.']); // prettier-ignore
      await leave();
    }
  });
});
