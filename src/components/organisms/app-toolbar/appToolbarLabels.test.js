/**
 * Toolbar_Labels and the Interaction_Context groups (task 29.1): `labelsShown`
 * over coarse and fine Primary_Pointers with and without the stored setting;
 * a coarse toolbar draws a short label under each icon inside its 44 px
 * button and a fine one does not, with the accessible names unchanged; the
 * Labels toggle flips the labels and persists `ui.toolbar.labels`; the
 * Explore, Push/pull, and Build (Place, Erase, Undo; tasks 30.1, 30.2) groups render in order
 * as named groups in their tints with a separator and, while the labels show, their captions;
 * and the new controls keep 44 px targets, keyboard operation, and names.
 * **Validates: Requirements 38.1, 38.2, 38.8, 38.9, 38.10, 38.11, 38.19**
 */
import { expect } from "@open-wc/testing";
import { sendKeys } from "@web/test-runner-commands";
import { labelsShown } from "./appToolbarLabels.js";
import {
  item,
  mount,
  record,
  setWidth,
  settle,
  setup,
  stored,
  unmount,
} from "./appToolbarTestKit.js";

const box = (/** @type {Element} */ el) => el.getBoundingClientRect();
const shown = (/** @type {Element} */ el) =>
  getComputedStyle(el).display !== "none" && box(el).height > 0;
/** Mount on a coarse (touch) or fine Primary_Pointer, as the page sets it. */
async function at(fine, opts) {
  const t = await mount(opts);
  t.el.pointerFine = fine;
  await settle();
  return t;
}

describe("app-toolbar labels and Interaction_Contexts", () => {
  before(setup);
  afterEach(unmount);

  it("labelsShown: on for a coarse pointer, off for a fine one, the stored setting wins", () => {
    const rows = [true, false, null, undefined, "yes"].map((s) => [
      labelsShown({ fine: false }, s),
      labelsShown({ fine: true }, s),
    ]);
    expect(rows).to.deep.equal([
      [true, true],
      [false, false],
      [true, false],
      [true, false],
      [true, false],
    ]);
    expect(
      [labelsShown(null, null), labelsShown({}, null)],
      "unknown counts as fine",
    ).to.deep.equal([false, false]);
  });

  it("draws a short label under each icon on a coarse toolbar, none on a fine one", async () => {
    let { el, root } = await at(false);
    expect([el.labels, root.hasAttribute("data-labels")]).to.deep.equal([
      true,
      true,
    ]);
    const names = [];
    for (const b of root.querySelectorAll(".tb-bar button")) {
      const label = b.querySelector(".tb-label");
      const [bb, lb, ib] = [
        box(b),
        box(label),
        box(b.querySelector("app-icon")),
      ];
      expect(shown(label), b.getAttribute("aria-label")).to.equal(true);
      expect(lb.top, `${label.textContent} under its icon`).to.be.at.least(
        ib.bottom - 1,
      );
      expect(
        lb.left >= bb.left && lb.right <= bb.right && lb.bottom <= bb.bottom,
      ).to.equal(true);
      expect(Math.min(bb.width, bb.height), "still 44 x 44").to.be.at.least(44);
      expect(label.scrollWidth, `${label.textContent} fits`).to.be.at.most(
        label.clientWidth,
      );
      names.push(b.getAttribute("aria-label"));
    }
    expect(
      item(root, "tweezer").querySelector(".tb-label").textContent,
    ).to.equal("Tweezer");
    ({ el, root } = await at(true));
    expect([el.labels, root.hasAttribute("data-labels")]).to.deep.equal([
      false,
      false,
    ]);
    const fine = [...root.querySelectorAll(".tb-bar button")];
    expect(fine.some((b) => shown(b.querySelector(".tb-label")))).to.equal(
      false,
    );
    expect(
      fine.map((b) => b.getAttribute("aria-label")),
      "names unchanged",
    ).to.deep.equal(names);
    expect(Math.max(...fine.map((b) => box(b).height))).to.equal(44);
  });

  it("the Labels toggle flips the labels and persists ui.toolbar.labels", async () => {
    let { el, root } = await at(false);
    const toggle = () => item(root, "labels");
    expect(toggle().getAttribute("aria-pressed")).to.equal("true");
    toggle().click();
    await settle();
    expect([el.labels, toggle().getAttribute("aria-pressed")]).to.deep.equal([
      false,
      "false",
    ]);
    expect(stored()).to.deep.equal({
      x: -1,
      y: 8,
      autohide: true,
      labels: false,
    });
    ({ el, root } = await at(false));
    expect(el.labels, "restored over the coarse default").to.equal(false);
    el.pointerFine = true;
    toggle().click();
    await settle();
    expect([el.labels, stored().labels]).to.deep.equal([true, true]);
    ({ el } = await at(true));
    expect(el.labels, "restored over the fine default").to.equal(true);
  });

  it("draws the Explore, Push/pull, and Build groups in order, named, tinted, with captions while labelled", async () => {
    let { root } = await at(false);
    const groups = () => [
      ...root.querySelectorAll('.tb-tools > [role="group"]'),
    ];
    const keys = (g) =>
      [...g.querySelectorAll("[data-toolbar-item]")].map(
        (b) => b.dataset.toolbarItem,
      );
    expect(
      groups().map((g) => [g.getAttribute("aria-label"), keys(g)]),
    ).to.deep.equal([
      ["Explore", ["explore", "fit"]],
      ["Push/pull", ["tweezer", "afm", "hand", "slingshot"]],
      ["Build", ["place", "erase", "undo"]], // tasks 30.1, 30.2
      [
        "Radiation",
        [
          "photon",
          "electron",
          "source",
          "geiger",
          "spectrometer",
          "chamber",
          "analysis",
        ],
      ], // subatomic task 5.6
    ]);
    const tint = (g) =>
      getComputedStyle(g).getPropertyValue("--tb-tint").trim();
    expect(groups().map(tint)).to.deep.equal([
      "#60a5fa",
      "#fb923c",
      "#34d399",
      "#facc15",
    ]);
    const [ex, pp] = groups();
    // Explore is set off from the Brand_Button that leads the row (task 29.2).
    expect([
      ex.hasAttribute("data-sep"),
      pp.hasAttribute("data-sep"),
    ]).to.deep.equal([true, true]);
    expect(
      getComputedStyle(pp, "::before").content,
      "a separator before Push/pull",
    ).to.not.equal("none");
    expect(box(ex).right, "the groups do not overlap").to.be.at.most(
      box(pp).left,
    );
    const caps = () => groups().map((g) => g.querySelector(".tb-ctx-cap"));
    expect(caps().map((c) => [shown(c), c.textContent])).to.deep.equal([
      [true, "Explore"],
      [true, "Push/pull"],
      [true, "Build"],
      [true, "Radiation"],
    ]);
    expect(
      caps().every((c) => c.getAttribute("aria-hidden") === "true"),
      "named by the group",
    ).to.equal(true);
    const under = getComputedStyle(item(root, "afm"), "::after");
    expect([under.content !== "none", under.backgroundColor]).to.deep.equal([
      true,
      "rgb(251, 146, 60)",
    ]);
    ({ root } = await at(true));
    expect(caps().map(shown), "no captions without the labels").to.deep.equal([
      false,
      false,
      false,
      false,
    ]);
    expect(groups().map((g) => g.getAttribute("aria-label"))).to.deep.equal([
      "Explore",
      "Push/pull",
      "Build",
      "Radiation",
    ]);
  });

  it("keeps 44 px targets, keyboard operation, and names for Explore, Fit_View, Labels, Erase, and Undo", async () => {
    // 1800 px, so Labels stays on the row with every Radiation instrument.
    const { el, root, trapTool } = await at(true);
    await setWidth(el, 1800, 900);
    const actions = record(el, "toolbar-action");
    for (const k of ["explore", "fit", "labels", "erase", "undo"]) {
      const b = item(root, k);
      expect(Math.min(box(b).width, box(b).height), k).to.be.at.least(44);
      expect(b.getAttribute("aria-label"), k).to.match(/\S/);
      expect(b.querySelector("app-icon").name, k).to.equal(k);
    }
    item(root, "explore").focus();
    await sendKeys({ press: "Enter" });
    await settle();
    expect([
      trapTool.tool().id,
      item(root, "explore").getAttribute("aria-pressed"),
    ]).to.deep.equal(["explore", "true"]);
    expect(root.querySelector("[data-tb-status]").textContent).to.contain(
      "Explore",
    );
    await sendKeys({ press: "ArrowRight" });
    await sendKeys({ press: "Enter" });
    item(root, "labels").focus();
    await sendKeys({ press: "Space" });
    await settle();
    expect(actions).to.deep.equal([{ action: "fit" }, { action: "labels" }]);
    expect(el.labels, "Space toggled the labels on").to.equal(true);
    // The Erase_Tool and Edit_Undo (task 30.2): Enter selects Erase; Undo runs only while enabled.
    item(root, "erase").focus();
    await sendKeys({ press: "Enter" });
    await settle();
    expect([
      trapTool.tool().id,
      item(root, "erase").getAttribute("aria-pressed"),
    ]).to.deep.equal(["erase", "true"]);
    const undo = () => item(root, "undo");
    expect([
      undo().getAttribute("aria-disabled"),
      undo().getAttribute("aria-label"),
    ]).to.deep.equal(["true", "Undo the last add or erase (nothing to undo)"]);
    undo().focus();
    await sendKeys({ press: "Enter" });
    el.canUndo = true;
    await settle();
    expect([
      undo().getAttribute("aria-disabled"),
      undo().getAttribute("aria-label"),
    ]).to.deep.equal([null, "Undo the last add or erase"]);
    await sendKeys({ press: "Space" });
    expect(actions.slice(2), "only the enabled Undo fired").to.deep.equal([
      { action: "undo" },
    ]);
  });
});
