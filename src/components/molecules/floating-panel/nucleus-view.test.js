/** Browser integration for the Nucleus_View (tasks 15.18, 15.20; Req 60–61). */
import { expect } from "@open-wc/testing";
import SimState from "#store/SimState.js";
import { bindPanels } from "#pages/sandbox/sandboxPanels.js";
import {
  NUCLEUS_FRAME_BUDGET_MS,
  nucleusViewStats,
  renderNucleusViews,
} from "#sim/nucleusView.js";
import { radiationStoreStatus } from "#sim/radiationStore.js";
import { nucleusLayout } from "#sim/nucleusLayout.js";
import { nucleonCanvasPoint } from "#sim/nucleusZoom.js";
import { loadStyles, settle } from "./floatingPanelTestKit.js";

const KEYS = ["atoms", "selectedAtomId"];
let layer;
let saved;
const count = (root) =>
  root.querySelector("[data-nucleus-count]").textContent.trim();
const status = (root) =>
  root.querySelector("[data-nucleus-status]").textContent.trim();

before(async () => {
  saved = Object.fromEntries(KEYS.map((key) => [key, SimState[key]]));
  await loadStyles(["../../../styles/nucleus-view.css"]);
  localStorage.removeItem("ui.panel.inspector");
  localStorage.removeItem("ui.panel.nucleus-view");
  const html = await (await fetch("/src/index.html")).text();
  const shipped = new DOMParser()
    .parseFromString(html, "text/html")
    .getElementById("panelLayer");
  layer = document.importNode(shipped, true);
  layer.style.cssText =
    "position:fixed;inset:0 auto auto 0;width:1024px;height:720px";
  document.body.append(layer);
  bindPanels(layer);
  const inspector = layer.querySelector('[panel-id="inspector"]');
  inspector.state = "window";
  layer.querySelector("#inspDetail").hidden = false;
  await settle();
});

after(() => {
  layer.remove();
  Object.assign(SimState, saved);
  localStorage.removeItem("ui.panel.inspector");
  localStorage.removeItem("ui.panel.nucleus-view");
});

describe("Nucleus_View", () => {
  it("redraws composition changes, enlarges, sleeps while hidden, and budgets oganesson-294", async () => {
    const atom = { id: 71, comp: { z: 8, n: 8, ne: 8 }, mass: 16, symbol: "O" };
    SimState.atoms = [atom];
    SimState.selectedAtomId = atom.id;
    const root = layer.querySelector(".nucleus-view-inspector");
    let now = performance.now();
    expect(renderNucleusViews(now, true)).to.equal(true);
    expect(count(root)).to.equal("8 p (uud) + 8 n (udd) = 48 valence quarks");
    const first = nucleusViewStats().draws;

    atom.comp = { z: 9, n: 8, ne: 8 };
    renderNucleusViews((now += 20), false);
    expect(status(root)).to.equal("proton flies in");
    atom.comp = { z: 9, n: 9, ne: 8 };
    renderNucleusViews((now += 20), false);
    expect(status(root)).to.equal("neutron flies in");
    atom.comp = { z: 9, n: 9, ne: 9 };
    renderNucleusViews((now += 20), false);
    expect(status(root)).to.equal("electron changed · nucleus unchanged");
    expect(nucleusViewStats().draws).to.be.greaterThan(first + 2);

    root.querySelector("[data-open-nucleus]").click();
    await settle();
    const enlarged = layer.querySelector(
      'floating-panel[panel-id="nucleus-view"]',
    );
    expect(enlarged).to.exist;
    renderNucleusViews((now += 20), true);
    expect(count(enlarged)).to.equal(
      "9 p (uud) + 9 n (udd) = 54 valence quarks",
    );

    atom.comp = { z: 118, n: 176, ne: 118 };
    renderNucleusViews((now += 20), true);
    const heavy = nucleusViewStats();
    expect([heavy.markers, count(enlarged)]).to.deep.equal([
      294,
      "118 p (uud) + 176 n (udd) = 882 valence quarks",
    ]);
    expect(heavy.lastMs).to.be.at.most(NUCLEUS_FRAME_BUDGET_MS);

    enlarged.remove();
    layer.querySelector('[panel-id="inspector"]').state = "bar";
    await settle();
    const draws = nucleusViewStats().draws;
    expect(renderNucleusViews((now += 20), true)).to.equal(false);
    expect(nucleusViewStats().draws).to.equal(draws);
    expect(nucleusViewStats().visible).to.equal(0);
    expect(radiationStoreStatus().reasons).not.to.include("nucleus-view");
  });

  it("zooms tapped protons and neutrons and stills flux and sea for Reduced_Motion", async () => {
    const inspector = layer.querySelector('[panel-id="inspector"]');
    inspector.state = "window";
    layer.querySelector("#inspDetail").hidden = false;
    await settle();
    const atom = { id: 72, comp: { z: 1, n: 1, ne: 1 }, mass: 2, symbol: "H" };
    SimState.atoms = [atom];
    SimState.selectedAtomId = atom.id;
    let now = performance.now() + 2000;
    renderNucleusViews(now, true);
    const root = layer.querySelector(".nucleus-view-inspector");
    const canvas = root.querySelector("[data-nucleus-canvas]");
    const layout = nucleusLayout(1, 1);
    const tap = (kind) => {
      const marker = layout.nucleons.find((point) => point.kind === kind);
      const at = nucleonCanvasPoint(canvas, layout, marker);
      canvas.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: at.x, clientY: at.y }),
      );
    };

    tap("proton");
    renderNucleusViews((now += 100), false);
    expect(canvas.dataset.nucleusZoom).to.equal("proton");
    expect(status(root)).to.equal("proton · uud");
    const note = root.querySelector("[data-nucleus-zoom-note]");
    expect(note.hidden).to.equal(false);
    expect(note.textContent).to.include("u ≈ 2.16 MeV");
    expect(note.textContent).to.include("p 938.272 MeV");

    const moving = nucleusViewStats().draws;
    renderNucleusViews((now += 160), false);
    expect(nucleusViewStats().draws).to.be.greaterThan(moving);
    renderNucleusViews((now += 100), true);
    const still = nucleusViewStats().draws;
    renderNucleusViews((now += 1000), true);
    expect(nucleusViewStats().draws).to.equal(still);

    canvas.click();
    renderNucleusViews((now += 100), true);
    tap("neutron");
    renderNucleusViews((now += 100), true);
    expect(canvas.dataset.nucleusZoom).to.equal("neutron");
    expect(status(root)).to.equal("neutron · udd");

    inspector.state = "bar";
    await settle();
    renderNucleusViews((now += 100), true);
  });
});
