/**
 * The Cloud_Chamber_View toggle in the bound toolbar (subatomic-expansion
 * task 3.28; Req 34.9): in the Radiation group after the Geiger_Counter and
 * before the Radiation_Analysis toggle (task 13.17), a 44 px
 * named toggle with its Toolbar_Label; a tap turns the view on
 * (`SimState.view.cloudChamber`, persisted as `ui.view`) and the button
 * shows `aria-pressed`, a second tap turns it off; Space works from the
 * keyboard; while the scene has the Subatomic_Layer off (`radiationWhy`) it
 * is `aria-disabled` with the reason in its name, and a tap changes nothing
 * and shows the reason as the tooltip (the canvas-first-ui task 31.2 pattern).
 * **Validates: Requirements 34.9**
 */
import { expect } from "@open-wc/testing";
import { sendKeys, sendMouse } from "@web/test-runner-commands";
import SimState from "#store/SimState.js";
import { bindToolbar } from "#pages/sandbox/sandboxEventsToolbar.js";
import { bindCloudChamber } from "#pages/sandbox/sandboxCloudChamber.js";
import {
  item,
  mount,
  settle,
  setup,
  unmount,
  wait,
} from "./appToolbarTestKit.js";

const WHY =
  "This scene has the subatomic layer off: turn it on in the Developer drawer";
const box = (/** @type {Element} */ e) => e.getBoundingClientRect();
let el, root, unbind;
/** Tap the centre of `b` with the mouse. */
async function press(/** @type {Element} */ b) {
  const r = box(b);
  await sendMouse({ type: 'move', position: [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] }); // prettier-ignore
  await sendMouse({ type: "down" });
  await wait(30);
  await sendMouse({ type: "up" });
  await settle();
}

describe("app-toolbar Cloud_Chamber_View toggle", () => {
  before(setup);
  beforeEach(async () => {
    SimState.view = { mode: "ortho", locality: 1 };
    ({ el, root } = await mount());
    expect(bindToolbar()).to.equal(true);
    unbind = bindCloudChamber(document);
    await settle();
  });
  afterEach(async () => {
    unbind();
    SimState.view = { mode: "ortho", locality: 1 };
    await unmount();
  });

  it("sits in the Radiation group as a 44 px named toggle; a tap turns the view on and off", async () => {
    const groups = [...root.querySelectorAll('.tb-tools > [role="group"]')];
    const radiation = groups.find(
      (g) => g.getAttribute("aria-label") === "Radiation",
    );
    const b = item(root, "chamber");
    const keys = [...radiation.querySelectorAll('[data-toolbar-item]')].map((x) => x.dataset.toolbarItem); // prettier-ignore
    expect(keys).to.deep.equal([
      "photon",
      "electron",
      "source",
      "geiger",
      "spectrometer",
      "chamber",
      "analysis",
    ]);
    expect(Math.min(box(b).width, box(b).height)).to.be.at.least(44);
    expect(b.getAttribute('aria-label')).to.equal('Cloud chamber view: show only the particle tracks'); // prettier-ignore
    expect(b.querySelector(".tb-label")?.textContent).to.equal("Tracks");
    expect([b.getAttribute('aria-pressed'), b.hasAttribute('aria-disabled')]).to.deep.equal(['false', false]); // prettier-ignore
    await press(b);
    expect([SimState.view.cloudChamber, el.cloudChamber]).to.deep.equal([
      true,
      true,
    ]);
    expect(item(root, "chamber").getAttribute("aria-pressed")).to.equal("true");
    expect(el.tool, "a view toggle selects no Tool").to.not.equal("chamber");
    item(root, "chamber").focus();
    await sendKeys({ press: "Space" });
    await settle();
    expect([SimState.view.cloudChamber, item(root, 'chamber').getAttribute('aria-pressed')]).to.deep.equal([false, 'false']); // prettier-ignore
  });

  it("is disabled with the reason while the layer is off; a tap changes nothing and explains", async function () {
    this.timeout(4000);
    const tip = el.querySelector("[data-tb-tip]");
    el.radiationWhy = WHY;
    await settle();
    const b = item(root, "chamber");
    const name = b.getAttribute("aria-label");
    expect([b.getAttribute("aria-disabled"), name]).to.deep.equal([
      "true",
      `Cloud chamber view: show only the particle tracks, unavailable. ${WHY}`,
    ]);
    await press(b);
    expect([Boolean(SimState.view.cloudChamber), tip.hidden, tip.textContent]).to.deep.equal([false, false, name]); // prettier-ignore
    el.radiationWhy = "";
    await settle();
    await press(item(root, "chamber"));
    expect(SimState.view.cloudChamber).to.equal(true);
  });
});
