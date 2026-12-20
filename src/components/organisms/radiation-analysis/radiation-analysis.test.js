/**
 * The Radiation_Analysis panel (subatomic-expansion task 13.17; Req 44.1,
 * 44.2, 44.7, 44.8, 42.1; design Component 26 "Panel", OD26), with the real
 * toolbar and the page's `analysis` binding, at 1024 × 768 and 768 × 1024:
 * - the Radiation group's `analysis` toggle opens the Floating_Panel and
 *   closes it, and so does the panel's close button; the toggle shows
 *   `aria-pressed`;
 * - the panel holds the Energy, Detector, Tracks and Population tabs and a
 *   disabled Spectrum tab that says why, each with its mount point; arrow keys move
 *   between the tabs; Freeze and the Analysis_Window are pressed toggles;
 *   the Decay_Speed_Control sits in its header; every control is a 44 px
 *   target on screen;
 * - with the layer off it shows no data and says so, and shows the data
 *   when a Snapshot has the layer on;
 * - closed with the chamber view off it holds no store subscription, keeps
 *   no buffer and does no per-delivery or redraw work; open, it redraws at
 *   most 10 times a second.
 * **Validates: Requirements 44.1, 44.2, 44.7, 44.8, 42.1**
 */
import { expect } from "@open-wc/testing";
import { sendKeys } from "@web/test-runner-commands";
import SimState from "#store/SimState.js";
import { notifySnapshot, notifyTrackDelivery } from "#sim/snapshotTick.js";
import {
  snapshotListenerCount,
  trackListenerCount,
} from "#sim/snapshotTick.js";
import { radiationStoreStatus } from "#sim/radiationStore.js";
import { sessionOf } from "./radiationAnalysisSession.js";
import { LAYER_OFF_TEXT, REDRAW_MS } from "./radiationAnalysisModes.js";
import { $, TABLETS, box, content, delivery, item, leave, page, panel } from './radiationAnalysisTestKit.js'; // prettier-ignore
import { settle, styles } from "./radiationAnalysisTestKit.js";

const wait = (/** @type {number} */ ms) =>
  new Promise((r) => setTimeout(r, ms));
const tabs = () =>
  /** @type {HTMLElement[]} */ ([...content().querySelectorAll("[role=tab]")]);
/** A tab's visible label (the disabled tab's reason is a hidden description). */
const tabText = (/** @type {HTMLElement} */ t) =>
  [...t.childNodes].filter((n) => !(n instanceof HTMLElement && n.hidden)).map((n) => n.textContent).join('').trim(); // prettier-ignore
const shownPanels = () => [...content().querySelectorAll('[role=tabpanel]')].filter((p) => !p.hidden).map((p) => p.dataset.raPanel); // prettier-ignore
/** Every control of the panel is at least 44 × 44 CSS px and inside the viewport. */
function targets(/** @type {string} */ where) {
  const root = /** @type {HTMLElement} */ (
    panel()?.querySelector("[data-fp-root]")
  );
  for (const b of root.querySelectorAll("button")) {
    if (b.closest("[hidden]")) continue;
    b.scrollIntoView({ block: "nearest" });
    const r = box(b);
    const name = `${b.getAttribute("aria-label") ?? b.textContent?.trim()} at ${where}`;
    expect([r.width >= 44, r.height >= 44], name).to.deep.equal([true, true]);
    expect(r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, name).to.equal(true); // prettier-ignore
  }
}

describe("Radiation_Analysis panel", () => {
  before(styles);
  beforeEach(() => {
    SimState.subatomic = true;
  });
  afterEach(leave);

  it("opens from the Radiation group and closes, with its tabs, Freeze, window and decay speed, at both tablet viewports", async function () {
    this.timeout(20000);
    for (const [w, h] of TABLETS) {
      const { root } = await page(w, h);
      const toggle = item(root, "analysis");
      if (box(toggle).width < 44) {
        /** @type {HTMLElement} */ (
          root.querySelector("[data-tb-more-btn]")
        ).click();
        await settle();
      }
      const group = toggle.closest('[role="group"]');
      const expectedGroup = "More tools";
      expect([group?.getAttribute('aria-label'), toggle.getAttribute('aria-pressed'), toggle.querySelector('.tb-label')?.textContent]).to.deep.equal([expectedGroup, 'false', 'Analysis']); // prettier-ignore
      expect(
        Math.min(box(toggle).width, box(toggle).height),
        `${w}×${h}`,
      ).to.be.at.least(44);
      toggle.click();
      await settle();
      expect([panel()?.getAttribute('label'), item(root, 'analysis').getAttribute('aria-pressed')]).to.deep.equal(['Radiation analysis', 'true']); // prettier-ignore
      expect(panel()?.querySelector('[data-fp-root]')?.getAttribute('aria-label')).to.equal('Radiation analysis'); // prettier-ignore
      expect(
        tabs().map((t) => [
          tabText(t),
          t.getAttribute("aria-selected"),
          t.getAttribute("aria-disabled"),
        ]),
      ).to.deep.equal([
        // prettier-ignore
        ['Energy', 'true', null],
        ["Detector", "false", null],
        ["Tracks", "false", null],
        ["Population", "false", null],
        ['Spectrum', 'false', null], // prettier-ignore
      ]);
      expect(tabs()[4].getAttribute("aria-describedby")).to.equal(
        null,
        "Spectrum is available",
      );
      expect([...content().querySelectorAll('[data-ra-mount]')].map((m) => m.dataset.raMount)).to.deep.equal(['energy', 'detector', 'tracks', 'population', 'spectrum']); // prettier-ignore
      expect(shownPanels()).to.deep.equal(["energy"]);
      expect($('[data-ra-speed] .decay-speed')?.hidden, 'the Decay_Speed_Control in the header').to.equal(false); // prettier-ignore
      targets(`${w}×${h}`);
      tabs()[1].click();
      await settle();
      expect([content().mode, shownPanels()]).to.deep.equal([
        "detector",
        ["detector"],
      ]);
      tabs()[4].click();
      await settle();
      expect([content().mode, shownPanels()]).to.deep.equal([
        "spectrum",
        ["spectrum"],
      ]);
      tabs()[1].focus();
      await sendKeys({ press: "ArrowRight" });
      await settle();
      expect([content().mode, document.activeElement]).to.deep.equal([
        "tracks",
        tabs()[2],
      ]);
      await sendKeys({ press: "End" });
      await settle();
      expect([content().mode, document.activeElement], 'End chooses Spectrum').to.deep.equal(['spectrum', tabs()[4]]); // prettier-ignore
      $("[data-ra-freeze]").click();
      $('[data-ra-window="60s"]').click();
      await settle();
      expect([content().frozen, content().span, $('[data-ra-freeze]').getAttribute('aria-pressed'), $('[data-ra-window="60s"]').getAttribute('aria-pressed'), $('[data-ra-window="10s"]').getAttribute('aria-pressed')]).to.deep.equal([true, '60s', 'true', 'true', 'false']); // prettier-ignore
      expect($("[data-fp-summary]").textContent).to.equal(
        "Spectrum · 60 s · frozen",
      );
      item(root, "analysis").click();
      await settle();
      expect([panel(), item(root, 'analysis').getAttribute('aria-pressed'), document.querySelector('.decay-speed')]).to.deep.equal([null, 'false', null]); // prettier-ignore
      const shown = () => [/** @type {any} */ (panel())?.closed, panel()?.querySelector('[data-fp-root]')?.checkVisibility()]; // prettier-ignore
      item(root, "analysis").click();
      await settle();
      expect([content().mode, ...shown()], 'opens afresh, shown').to.deep.equal(['energy', false, true]); // prettier-ignore
      /** @type {HTMLElement} */ (
        panel()?.querySelector("[data-fp-close]")
      ).click();
      await settle();
      expect([panel(), item(root, 'analysis').getAttribute('aria-pressed')]).to.deep.equal([null, 'false']); // prettier-ignore
      item(root, "analysis").click();
      await settle();
      expect(shown(), "reopened after its close button, shown").to.deep.equal([
        false,
        true,
      ]);
      await leave();
    }
  });

  it("says the scene has the subatomic layer off and shows no data, at both tablet viewports", async function () {
    this.timeout(20000);
    for (const [w, h] of TABLETS) {
      SimState.subatomic = false;
      const { root } = await page(w, h);
      item(root, "analysis").click();
      await settle();
      const off = $("[data-ra-layer-off]");
      expect([off.hidden, off.textContent?.trim(), shownPanels()]).to.deep.equal([false, LAYER_OFF_TEXT, []]); // prettier-ignore
      expect(box(off).height, `${w}×${h}`).to.be.above(0);
      expect([$('[data-ra-speed] .decay-speed')?.hidden, $('[data-fp-summary]').textContent], 'no decay speed with the layer off (Req 42.1)').to.deep.equal([true, 'Subatomic layer off']); // prettier-ignore
      targets(`${w}×${h}, layer off`);
      SimState.subatomic = true;
      notifySnapshot();
      await settle();
      expect([off.hidden, shownPanels(), $('[data-ra-speed] .decay-speed')?.hidden]).to.deep.equal([true, ['energy'], false]); // prettier-ignore
      await leave();
    }
  });

  it("does no work while closed with the chamber view off, and redraws at most 10 times a second while open", async function () {
    this.timeout(20000);
    for (const [w, h] of TABLETS) {
      const [tracks, snaps] = [trackListenerCount(), snapshotListenerCount()];
      const { root } = await page(w, h);
      expect(radiationStoreStatus()).to.deep.equal({ subscribed: false, allocated: false, ring: false, reasons: [], deliveries: 0, births: 0 }); // prettier-ignore
      notifyTrackDelivery(/** @type {any} */ (delivery([[1, 3, 5485.56]])));
      expect([radiationStoreStatus().allocated, trackListenerCount(), snapshotListenerCount()], 'closed: nothing listens').to.deep.equal([false, tracks, snaps]); // prettier-ignore
      item(root, "analysis").click();
      await settle();
      const el = content();
      expect([radiationStoreStatus().reasons, trackListenerCount(), snapshotListenerCount()]).to.deep.equal([['panel'], tracks + 1, snaps + 1]); // prettier-ignore
      const t0 = performance.now();
      const s = /** @type {NonNullable<ReturnType<typeof sessionOf>>} */ (
        sessionOf(el)
      );
      const start = s.redraws;
      for (let i = 0; i < 30; i++) {
        notifyTrackDelivery(/** @type {any} */ (delivery([[100 + i, 0, 511], [200 + i, 3, 5485.56]], 10 + i))); // prettier-ignore
        await wait(10);
      }
      await wait(REDRAW_MS + 20);
      const ms = performance.now() - t0;
      expect(s.redraws - start, `${s.redraws - start} redraws in ${ms.toFixed(0)} ms`).to.be.at.most(Math.ceil(ms / REDRAW_MS) + 1); // prettier-ignore
      expect(radiationStoreStatus()).to.include({ subscribed: true, allocated: true, ring: true, births: 60, deliveries: 30 }); // prettier-ignore
      await settle();
      // The Energy mode's histogram (task 13.18) counts them in its window.
      expect($('[data-ra-energy-note]').textContent).to.equal('60 births in the window (α 30, γ 30).'); // prettier-ignore
      item(root, "analysis").click();
      await settle();
      expect([sessionOf(el), el.isConnected, trackListenerCount(), snapshotListenerCount()], 'closed: no session, no listener').to.deep.equal([null, false, tracks, snaps]); // prettier-ignore
      expect(radiationStoreStatus()).to.deep.equal({ subscribed: false, allocated: false, ring: false, reasons: [], deliveries: 0, births: 0 }); // prettier-ignore
      const redraws = s.redraws;
      notifyTrackDelivery(/** @type {any} */ (delivery([[999, 1, 20]])));
      await wait(REDRAW_MS + 20);
      expect([s.redraws, radiationStoreStatus().allocated], 'no redraw or buffer after close').to.deep.equal([redraws, false]); // prettier-ignore
      await leave();
    }
  });
});
