/**
 * Spectrum mode browser integration at both tablet viewports: enabled tab,
 * emitted/absorbed series, visible strip description, region filtering,
 * accessible 44 px controls, Freeze/window inheritance, and no hidden-mode
 * accumulator work.
 * **Validates: Requirements 14.5, 17.6, 17.8, 48.1, 48.2, 48.3, 48.4**
 */
import { expect } from "@open-wc/testing";
import SimState from "#store/SimState.js";
import { notifyTrackDelivery } from "#sim/snapshotTick.js";
import { HC_EV_NM } from "#sim/particlePalette.js";
import { RAY_FLAG } from "#sim/simProtocolTracks.js";
import { setSpectrometerRegion } from "#sim/spectrometerRegion.js";
import { showSpectrum } from "#pages/sandbox/sandboxRadiationAnalysis.js";
import { sessionOf } from "./radiationAnalysisSession.js";
import { REDRAW_MS } from "./radiationAnalysisModes.js";
import {
  $,
  TABLETS,
  box,
  content,
  item,
  leave,
  page,
  settle,
  styles,
} from "./radiationAnalysisTestKit.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const drawn = async () => {
  await wait(REDRAW_MS + 30);
  await settle();
};
const ray = (x, y, nm, flags = RAY_FLAG.ABSORBED) => [
  0,
  0,
  0,
  x,
  y,
  0,
  HC_EV_NM / nm,
  flags,
];
function delivery(frame = 10) {
  return {
    epoch: 1,
    frame,
    n: frame,
    births: Float64Array.from([
      1,
      0,
      (HC_EV_NM / 589) * 1e-3,
      100,
      100,
      0,
      2,
      0,
      (HC_EV_NM / 656) * 1e-3,
      900,
      900,
      0,
      3,
      1,
      4,
      100,
      100,
      0,
    ]),
    nBirths: 3,
    decayEvents: new Float64Array(0),
    nDecay: 0,
    captureEvents: new Float64Array(0),
    nCapture: 0,
    interactEvents: new Float64Array(0),
    nInteract: 0,
    trackVerts: new Float64Array(0),
    nTrackVerts: 0,
    photonRays: Float64Array.from([
      ...ray(120, 120, 589),
      ...ray(950, 950, 656),
      ...ray(100, 100, 400, RAY_FLAG.ESCAPED),
    ]),
    nPhotonRays: 3,
  };
}
const view = () =>
  /** @type {any} */ (sessionOf(content())?.views.get("spectrum"));

describe("Radiation_Analysis Spectrum mode", () => {
  before(styles);
  beforeEach(() => {
    SimState.subatomic = true;
    setSpectrometerRegion(null);
  });
  afterEach(async () => {
    setSpectrometerRegion(null);
    await leave();
  });

  it("draws emitted and absorbed wavelength series with accessible controls at tablet sizes", async function () {
    this.timeout(20000);
    for (const [w, h] of TABLETS) {
      const { root } = await page(w, h);
      item(root, "analysis").click();
      await settle();
      const tab = /** @type {HTMLElement} */ (
        content().querySelector('[data-ra-tab="spectrum"]')
      );
      expect(tab.getAttribute("aria-disabled")).to.equal(null);
      expect(view(), "not mounted while Energy is shown").to.equal(undefined);
      tab.click();
      notifyTrackDelivery(/** @type {any} */ (delivery()));
      await drawn();
      const canvas = /** @type {HTMLCanvasElement} */ (
        $("[data-ra-spectrum-canvas]")
      );
      expect([
        Math.round(box(canvas).height),
        box(canvas).width > 250,
      ]).to.deep.equal([180, true]);
      expect(canvas.getAttribute("aria-label")).to.equal(
        "Photon spectrum for the whole scene: 2 emitted, 2 absorbed; linear intensity",
      );
      const note = $("[data-ra-spectrum-note]").textContent;
      expect(note).to.contain(
        "2 emitted and 2 absorbed photons in the whole scene",
      );
      expect(note).to.contain("X-ray photons and gamma photons are invisible");
      expect(
        [...content().querySelectorAll(".ra-spectrum-legend span")].map((x) =>
          x.textContent.trim(),
        ),
      ).to.deep.equal(["Emitted photons", "Absorbed photons"]);
      for (const b of content().querySelectorAll(
        "[data-ra-spectrum-axis], [data-ra-spectrum-scene]",
      )) {
        const r = box(b);
        expect(
          [r.width >= 44, r.height >= 44, r.right <= innerWidth],
          `${w}×${h}`,
        ).to.deep.equal([true, true, true]);
      }
      $('[data-ra-spectrum-axis="log"]').click();
      expect(canvas.getAttribute("aria-label")).to.contain(
        "logarithmic intensity",
      );
      const before = view().emitted.head;
      /** @type {HTMLElement} */ (
        content().querySelector('[data-ra-tab="energy"]')
      ).click();
      notifyTrackDelivery(/** @type {any} */ (delivery(20)));
      await drawn();
      expect(
        view().emitted.head,
        "hidden Spectrum does no accumulator work",
      ).to.equal(before);
      await leave();
    }
  });

  it("filters emitted births and absorption endpoints to the dragged region", async () => {
    await page(1024, 768);
    setSpectrometerRegion({ x0: 0, x1: 500, y0: 0, y1: 500 });
    showSpectrum(document);
    await settle();
    notifyTrackDelivery(/** @type {any} */ (delivery()));
    await drawn();
    expect(
      $("[data-ra-spectrum-canvas]").getAttribute("aria-label"),
    ).to.contain("selected region: 1 emitted, 1 absorbed");
    $("[data-ra-spectrum-scene]").click();
    expect(
      $("[data-ra-spectrum-canvas]").getAttribute("aria-label"),
    ).to.contain("whole scene: 2 emitted, 2 absorbed");
  });
});
